"""
Joey Booth Processor Lambda
Triggered by DynamoDB Streams on JoeyBooth_Events table.
Enriches events with school_id and student_name, and creates attendance records.
"""
import json
import boto3
import time
import os
from decimal import Decimal
from datetime import datetime, timezone

# --- CONFIGURATION ---
dynamodb = boto3.resource('dynamodb')

# Table names from environment
REPORT_TABLE_NAME = os.environ.get('TABLE_NAME', 'JoeyBooth_Events')
INVENTORY_TABLE_NAME = os.environ.get('INVENTORY_TABLE_NAME', 'JoeyInventory')
STUDENT_TABLE_NAME = os.environ.get('STUDENT_TABLE_NAME', 'JoeyStudentRoster')
BOOTHS_TABLE_NAME = os.environ.get('BOOTHS_TABLE_NAME', 'JoeyBooths')
ATTENDANCE_TABLE = os.environ.get('ATTENDANCE_TABLE', 'JoeyAttendance')
SCHOOLS_TABLE = os.environ.get('SCHOOLS_TABLE', 'JoeySchools')

# Table references
report_table = dynamodb.Table(REPORT_TABLE_NAME)
inventory_table = dynamodb.Table(INVENTORY_TABLE_NAME)
student_table = dynamodb.Table(STUDENT_TABLE_NAME)
booths_table = dynamodb.Table(BOOTHS_TABLE_NAME)
attendance_table = dynamodb.Table(ATTENDANCE_TABLE)
schools_table = dynamodb.Table(SCHOOLS_TABLE)

# Default settings
DEFAULT_SCHOOL = "joey_systems_hq"
DEFAULT_STUDENT = "Guest User"


def lambda_handler(event, context):
    """Handle DynamoDB Stream events or direct API calls."""
    try:
        # Check if this is a DynamoDB Stream event
        if 'Records' in event:
            # DynamoDB Stream event
            for record in event['Records']:
                if record['eventName'] == 'INSERT':
                    new_image = record['dynamodb'].get('NewImage', {})
                    process_event(deserialize_dynamodb(new_image))
            return {'statusCode': 200, 'body': 'Stream processed'}
        else:
            # Direct API call (legacy support)
            if 'body' in event:
                body = json.loads(event['body'])
            else:
                body = event
            return process_event(body)

    except Exception as e:
        print(f"CRITICAL ERROR: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }


def deserialize_dynamodb(item):
    """Convert DynamoDB format to regular Python dict."""
    result = {}
    for key, value in item.items():
        if 'S' in value:
            result[key] = value['S']
        elif 'N' in value:
            result[key] = value['N']
        elif 'BOOL' in value:
            result[key] = value['BOOL']
        elif 'NULL' in value:
            result[key] = None
        else:
            result[key] = str(value)
    return result


def process_event(body):
    """Process a single emotion event - enrich and create attendance if applicable."""
    booth_id = body.get('booth_id', 'unknown_booth')
    emotion = body.get('emotion', 'UNKNOWN')
    nfc_uuid = body.get('nfc_uuid', 'NO_CARD_TAPPED')
    timestamp = body.get('timestamp', str(time.time()))

    # Skip if no NFC card (guest check-in)
    if nfc_uuid in ['NO_CARD_TAPPED', 'GUEST_NO_CARD', '']:
        print(f"⏭️ Skipping guest check-in (no NFC)")
        return success_response("Guest check-in - no processing needed")

    # --- 1. BOOTH LOOKUP (Try new JoeyBooths table first, fall back to JoeyInventory) ---
    booth_info = lookup_booth(booth_id)
    school_id = booth_info.get('school_id', DEFAULT_SCHOOL)
    tracks_attendance = booth_info.get('tracks_attendance', False)

    # --- 2. STUDENT LOOKUP ---
    student_info = lookup_student(nfc_uuid)
    student_name = student_info.get('student_name', DEFAULT_STUDENT)

    # --- 3. UPDATE THE EVENT WITH ENRICHED DATA ---
    try:
        report_table.update_item(
            Key={
                'booth_id': booth_id,
                'timestamp': timestamp
            },
            UpdateExpression='SET school_id = :sid, student_name = :sn, processed_at = :pa',
            ExpressionAttributeValues={
                ':sid': school_id,
                ':sn': student_name,
                ':pa': str(time.time())
            }
        )
        print(f"✅ Event enriched: {student_name} @ {school_id}")
    except Exception as e:
        print(f"⚠️ Could not update event: {e}")

    # --- 4. CREATE ATTENDANCE RECORD (if booth tracks attendance) ---
    if tracks_attendance and nfc_uuid not in ['NO_CARD_TAPPED', 'GUEST_NO_CARD']:
        create_attendance_record(
            school_id=school_id,
            booth_id=booth_id,
            nfc_uuid=nfc_uuid,
            student_name=student_name,
            emotion=emotion,
            timestamp=timestamp
        )

    return success_response(f"Processed: {student_name} @ {school_id}")


def lookup_booth(booth_id):
    """Look up booth in JoeyBooths (preferred) or JoeyInventory (legacy)."""
    # Try new JoeyBooths table first
    try:
        response = booths_table.get_item(Key={'booth_id': booth_id})
        if 'Item' in response:
            print(f"✅ Found booth in JoeyBooths: {booth_id}")
            return response['Item']
    except Exception as e:
        print(f"⚠️ JoeyBooths lookup error: {e}")

    # Fall back to JoeyInventory
    try:
        response = inventory_table.get_item(Key={'booth_id': booth_id})
        if 'Item' in response:
            print(f"✅ Found booth in JoeyInventory: {booth_id}")
            # Legacy table doesn't have tracks_attendance, default based on type
            item = response['Item']
            item['tracks_attendance'] = True  # Assume legacy booths track attendance
            return item
    except Exception as e:
        print(f"❌ Inventory lookup error: {e}")

    print(f"⚠️ Booth not found: {booth_id}, using defaults")
    return {'school_id': DEFAULT_SCHOOL, 'tracks_attendance': False}


def lookup_student(nfc_uuid):
    """Look up student by NFC UUID."""
    try:
        response = student_table.get_item(Key={'nfc_uuid': nfc_uuid})
        if 'Item' in response:
            print(f"👤 Found student: {response['Item'].get('student_name')}")
            return response['Item']
    except Exception as e:
        print(f"❌ Student lookup error: {e}")

    print(f"⚠️ NFC not recognized: {nfc_uuid}")
    return {'student_name': DEFAULT_STUDENT}


def create_attendance_record(school_id, booth_id, nfc_uuid, student_name, emotion, timestamp):
    """Create or update attendance record for the day."""
    # Get today's date in school's timezone (default to UTC for now)
    today = datetime.now(timezone.utc).strftime('%Y-%m-%d')
    check_in_time = datetime.now(timezone.utc).strftime('%H:%M:%S')

    # Create composite key
    attendance_id = f"{school_id}#{today}#{nfc_uuid}"

    # Check if attendance already exists for today
    try:
        existing = attendance_table.get_item(Key={'attendance_id': attendance_id})
        if 'Item' in existing:
            print(f"📋 Attendance already recorded for {student_name} today")
            return  # Already checked in today
    except Exception as e:
        print(f"⚠️ Error checking existing attendance: {e}")

    # Determine status based on school's tardy threshold
    status = determine_attendance_status(school_id, check_in_time)

    # Calculate TTL (1 year from now)
    expires_at = int(time.time()) + (365 * 24 * 60 * 60)

    # Create attendance record
    attendance_record = {
        'attendance_id': attendance_id,
        'school_id': school_id,
        'date': today,
        'booth_id': booth_id,
        'nfc_uuid': nfc_uuid,
        'student_name': student_name,
        'check_in_time': check_in_time,
        'check_in_emotion': emotion,
        'status': status,
        'marked_by': 'auto',
        'created_at': datetime.now(timezone.utc).isoformat(),
        'expires_at': expires_at
    }

    try:
        attendance_table.put_item(Item=attendance_record)
        print(f"✅ Attendance created: {student_name} - {status} @ {check_in_time}")
    except Exception as e:
        print(f"❌ Error creating attendance: {e}")


def determine_attendance_status(school_id, check_in_time):
    """Determine if student is present or tardy based on school settings."""
    try:
        response = schools_table.get_item(Key={'school_id': school_id})
        if 'Item' in response:
            school = response['Item']
            tardy_threshold = school.get('tardy_threshold', '08:15')

            # Compare times (simple string comparison works for HH:MM:SS format)
            if check_in_time > tardy_threshold:
                print(f"⏰ Tardy: {check_in_time} > {tardy_threshold}")
                return 'tardy'
    except Exception as e:
        print(f"⚠️ Could not check tardy threshold: {e}")

    return 'present'


def success_response(message):
    """Return a success response."""
    return {
        'statusCode': 200,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*'
        },
        'body': json.dumps({'message': message})
    }
