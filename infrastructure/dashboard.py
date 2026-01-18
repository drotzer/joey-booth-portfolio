import json
import boto3
from boto3.dynamodb.conditions import Key
from decimal import Decimal
import logging
import os
from datetime import datetime

# --- CONFIGURATION ---
dynamodb = boto3.resource('dynamodb')
events_table = dynamodb.Table(os.environ.get('TABLE_NAME', 'JoeyBooth_Events'))
roster_table = dynamodb.Table(os.environ.get('STUDENT_TABLE', 'JoeyStudentRoster'))
inventory_table = dynamodb.Table("JoeyInventory")
booths_table = dynamodb.Table(os.environ.get('BOOTHS_TABLE', 'JoeyBooths'))
attendance_table = dynamodb.Table(os.environ.get('ATTENDANCE_TABLE', 'JoeyAttendance'))
schools_table = dynamodb.Table(os.environ.get('SCHOOLS_TABLE', 'JoeySchools'))

# Set up logging for FERPA audit trail
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Superuser role - can view all schools
SUPERUSER_ROLE = "superuser"
SUPPORT_ROLE = "support"
TEACHER_ROLE = "teacher"

# Superuser emails (fallback until Cognito custom attribute is configured)
SUPERUSER_EMAILS = [
    "your-admin-email@example.com"  # Replace with your superuser email
]

class DecimalEncoder(json.JSONEncoder):
    def default(self, obj):
        if isinstance(obj, Decimal):
            return float(obj)
        return super(DecimalEncoder, self).default(obj)


def log_pii_access(user_email, school_id, action, record_count):
    """
    FERPA Audit Log: Records every access to student PII.
    These logs are retained in CloudWatch for compliance auditing.
    """
    logger.info(json.dumps({
        "audit_type": "FERPA_PII_ACCESS",
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "user": user_email,
        "school_id": school_id,
        "action": action,
        "records_accessed": record_count
    }))


def get_user_context(event):
    """
    Extract user context from JWT token claims.
    Returns: dict with school_id, user_email, user_role, booth_id, is_superuser, is_support, is_teacher
    """
    try:
        claims = event.get('requestContext', {}).get('authorizer', {}).get('jwt', {}).get('claims', {})
        school_id = claims.get('custom:school_id')
        user_email = claims.get('email', 'unknown')
        user_role = claims.get('custom:role', 'user')
        booth_id = claims.get('custom:booth_id')

        # Check superuser status via role attribute OR email whitelist
        is_superuser = (user_role == SUPERUSER_ROLE) or (user_email in SUPERUSER_EMAILS)
        is_support = user_role == SUPPORT_ROLE
        is_teacher = user_role == TEACHER_ROLE

        return {
            'school_id': school_id,
            'user_email': user_email,
            'user_role': user_role,
            'booth_id': booth_id,
            'is_superuser': is_superuser,
            'is_support': is_support,
            'is_teacher': is_teacher,
            'can_view_all_schools': is_superuser or is_support
        }
    except Exception as e:
        logger.error(f"Failed to extract user context from token: {e}")
        return {
            'school_id': None,
            'user_email': 'unknown',
            'user_role': 'user',
            'booth_id': None,
            'is_superuser': False,
            'is_support': False,
            'is_teacher': False,
            'can_view_all_schools': False
        }


def get_all_schools():
    """Get list of all schools from schools table."""
    try:
        response = schools_table.scan(
            ProjectionExpression="school_id, school_name"
        )
        schools = []
        for item in response.get('Items', []):
            sid = item.get('school_id')
            if sid:
                schools.append({
                    'school_id': sid,
                    'school_name': item.get('school_name', sid)
                })
        return schools
    except Exception as e:
        logger.error(f"Error fetching schools: {e}")
        return []


def lambda_handler(event, context):
    """
    FERPA-Compliant Dashboard API with Role-Based Access

    Supports:
    - Regular users: See only their school's data
    - Teachers: See only their booth's data
    - Superusers/Support: Can view any school's data via ?school_id= parameter
    - GET /reports - List events
    - GET /reports?schools=list - List all schools (superuser/support only)
    - GET /attendance - Get attendance data
    - PUT /attendance - Update attendance status
    - GET /booths - List booths for school
    """
    # Get HTTP method and path
    http_method = event.get('requestContext', {}).get('http', {}).get('method', 'GET')
    path = event.get('rawPath', '')

    # Get user context from JWT
    user_ctx = get_user_context(event)

    logger.info(f"Dashboard access: user={user_ctx['user_email']}, role={user_ctx['user_role']}, path={path}")

    # Route to appropriate handler
    try:
        if '/attendance' in path:
            if http_method == 'GET':
                return handle_get_attendance(event, user_ctx)
            elif http_method == 'PUT':
                return handle_update_attendance(event, user_ctx)
        elif '/booths' in path:
            return handle_get_booths(event, user_ctx)
        else:
            # Default: reports endpoint
            return handle_reports(event, user_ctx)
    except Exception as e:
        logger.error(f"Dashboard error: {str(e)}")
        return response(500, {'error': 'Internal server error', 'message': str(e)})


def handle_reports(event, user_ctx):
    """Handle GET /reports endpoint."""
    # Parse query parameters
    query_params = event.get('queryStringParameters') or {}
    requested_school = query_params.get('school_id')
    list_schools = query_params.get('schools') == 'list'

    user_school_id = user_ctx['school_id']
    user_email = user_ctx['user_email']
    is_superuser = user_ctx['is_superuser']
    can_view_all = user_ctx['can_view_all_schools']

    # --- SUPERUSER/SUPPORT: List all schools ---
    if list_schools:
        if not can_view_all:
            return response(403, {'error': 'Superuser/Support access required'})

        schools = get_all_schools()
        return response(200, {'schools': schools})

    # --- DETERMINE WHICH SCHOOL TO QUERY ---
    if can_view_all and requested_school:
        # Superuser can view any school
        school_id = requested_school
        logger.info(f"Superuser {user_email} accessing school: {school_id}")
    elif user_school_id:
        # Regular user sees their own school
        school_id = user_school_id
    else:
        # No school assigned - return all data for backward compatibility
        # This allows existing users to still see data during transition
        logger.warning(f"No school_id for user {user_email}, returning all data (legacy mode)")
        return handle_legacy_mode(user_email)

    try:
        # Query events for the specified school
        events_response = events_table.query(
            IndexName='school_id-index',
            KeyConditionExpression=Key('school_id').eq(school_id),
            ScanIndexForward=False,
            Limit=500
        )
        events = events_response.get('Items', [])

        logger.info(f"Retrieved {len(events)} events for school {school_id}")

        # Get student roster for PII resolution
        roster_response = roster_table.query(
            IndexName='school_id-index',
            KeyConditionExpression=Key('school_id').eq(school_id)
        )
        roster_items = roster_response.get('Items', [])

        # Build lookup map
        student_map = {}
        for student in roster_items:
            nfc_uuid = student.get('nfc_uuid')
            if nfc_uuid:
                student_map[nfc_uuid] = {
                    'student_name': student.get('student_name', 'Unknown Student'),
                    'grade': student.get('grade'),
                    'counselor': student.get('counselor'),
                    'student_id': student.get('student_id')
                }

        # FERPA Audit Log
        log_pii_access(
            user_email=user_email,
            school_id=school_id,
            action="DASHBOARD_VIEW",
            record_count=len(roster_items)
        )

        # Enrich events with student names
        enriched_events = []
        for event_item in events:
            nfc_uuid = event_item.get('nfc_uuid')
            student_info = student_map.get(nfc_uuid, {})

            enriched_event = {
                **event_item,
                'student_name': student_info.get('student_name', 'Unknown'),
                'grade': student_info.get('grade'),
                'counselor': student_info.get('counselor'),
            }
            enriched_events.append(enriched_event)

        return {
            'statusCode': 200,
            'body': json.dumps({
                'events': enriched_events,
                'school_id': school_id,
                'is_superuser': is_superuser,
                'meta': {
                    'total_events': len(enriched_events),
                    'total_students': len(student_map),
                    'query_timestamp': datetime.utcnow().isoformat() + "Z"
                }
            }, cls=DecimalEncoder)
        }

    except Exception as e:
        logger.error(f"Dashboard error for school {school_id}: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({
                'error': 'Internal server error',
                'message': 'Failed to load dashboard data.'
            })
        }


def handle_legacy_mode(user_email):
    """
    Backward compatibility: Return all events when user has no school_id.
    This ensures existing users can still access data during migration.
    """
    try:
        response = events_table.scan(Limit=500)
        events = response.get('Items', [])

        # Get all roster items for name resolution
        roster_response = roster_table.scan()
        roster_items = roster_response.get('Items', [])

        student_map = {}
        for student in roster_items:
            nfc_uuid = student.get('nfc_uuid')
            if nfc_uuid:
                student_map[nfc_uuid] = {
                    'student_name': student.get('student_name', 'Unknown Student'),
                    'grade': student.get('grade'),
                    'counselor': student.get('counselor'),
                }

        log_pii_access(user_email, "ALL_SCHOOLS", "LEGACY_VIEW", len(roster_items))

        enriched_events = []
        for event_item in events:
            nfc_uuid = event_item.get('nfc_uuid')
            student_info = student_map.get(nfc_uuid, {})
            enriched_event = {
                **event_item,
                'student_name': student_info.get('student_name', 'Unknown'),
                'grade': student_info.get('grade'),
                'counselor': student_info.get('counselor'),
            }
            enriched_events.append(enriched_event)

        return {
            'statusCode': 200,
            'body': json.dumps({
                'events': enriched_events,
                'school_id': None,
                'is_superuser': False,
                'legacy_mode': True,
                'meta': {
                    'total_events': len(enriched_events),
                    'total_students': len(student_map),
                    'query_timestamp': datetime.utcnow().isoformat() + "Z"
                }
            }, cls=DecimalEncoder)
        }
    except Exception as e:
        logger.error(f"Legacy mode error: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({'error': 'Failed to load data'})
        }


# =============================================================================
# ATTENDANCE HANDLERS
# =============================================================================

def handle_get_attendance(event, user_ctx):
    """
    Get attendance records for a specific date and booth.
    Teachers see only their booth's students.
    Admins can query any booth.
    """
    query_params = event.get('queryStringParameters') or {}
    date = query_params.get('date', datetime.utcnow().strftime('%Y-%m-%d'))
    requested_booth = query_params.get('booth_id')
    requested_school = query_params.get('school_id')

    user_email = user_ctx['user_email']
    user_booth_id = user_ctx['booth_id']
    user_school_id = user_ctx['school_id']
    is_teacher = user_ctx['is_teacher']
    can_view_all = user_ctx['can_view_all_schools']

    # Determine which booth to query
    if is_teacher:
        # Teachers can only see their assigned booth
        if not user_booth_id:
            return response(400, {'error': 'Teacher has no assigned booth'})
        booth_id = user_booth_id
    elif requested_booth:
        # Admin/superuser can query any booth
        booth_id = requested_booth
    else:
        # No specific booth - return school-wide attendance
        booth_id = None

    # Determine which school to query
    if can_view_all and requested_school:
        school_id = requested_school
    else:
        school_id = user_school_id

    try:
        if booth_id:
            # Query by booth
            result = attendance_table.query(
                IndexName='booth_date-index',
                KeyConditionExpression=Key('booth_id').eq(booth_id) & Key('date').eq(date)
            )
        elif school_id:
            # Query by school
            result = attendance_table.query(
                IndexName='school_date-index',
                KeyConditionExpression=Key('school_id').eq(school_id) & Key('date').eq(date)
            )
        else:
            return response(400, {'error': 'No school or booth specified'})

        attendance_records = result.get('Items', [])

        # FERPA audit log
        log_pii_access(user_email, school_id or 'unknown', 'ATTENDANCE_VIEW', len(attendance_records))

        # Calculate summary stats
        summary = {
            'present': sum(1 for r in attendance_records if r.get('status') == 'present'),
            'tardy': sum(1 for r in attendance_records if r.get('status') == 'tardy'),
            'absent': sum(1 for r in attendance_records if r.get('status') == 'absent'),
            'excused': sum(1 for r in attendance_records if r.get('status') == 'excused'),
            'total': len(attendance_records)
        }

        return response(200, {
            'attendance': attendance_records,
            'date': date,
            'booth_id': booth_id,
            'school_id': school_id,
            'summary': summary
        })

    except Exception as e:
        logger.error(f"Attendance query error: {e}")
        return response(500, {'error': 'Failed to fetch attendance'})


def handle_update_attendance(event, user_ctx):
    """
    Update an attendance record (mark present/absent/tardy/excused, add notes).
    Teachers can update their booth's students.
    Admins can update any student.
    """
    try:
        body = json.loads(event.get('body', '{}'))
    except:
        return response(400, {'error': 'Invalid JSON body'})

    attendance_id = body.get('attendance_id')
    new_status = body.get('status')
    notes = body.get('notes', '')

    if not attendance_id:
        return response(400, {'error': 'attendance_id is required'})

    if new_status and new_status not in ['present', 'absent', 'tardy', 'excused']:
        return response(400, {'error': 'Invalid status. Must be: present, absent, tardy, excused'})

    user_email = user_ctx['user_email']
    user_booth_id = user_ctx['booth_id']
    is_teacher = user_ctx['is_teacher']
    can_view_all = user_ctx['can_view_all_schools']

    # Verify teacher can only update their booth's attendance
    if is_teacher:
        # Check if attendance record belongs to teacher's booth
        try:
            existing = attendance_table.get_item(Key={'attendance_id': attendance_id})
            if 'Item' not in existing:
                return response(404, {'error': 'Attendance record not found'})

            record = existing['Item']
            if record.get('booth_id') != user_booth_id:
                return response(403, {'error': 'Cannot update attendance for another booth'})
        except Exception as e:
            logger.error(f"Error checking attendance record: {e}")
            return response(500, {'error': 'Failed to verify access'})

    # Build update expression
    update_expr = 'SET updated_at = :updated_at, marked_by = :marked_by'
    expr_values = {
        ':updated_at': datetime.utcnow().isoformat(),
        ':marked_by': f"{'teacher' if is_teacher else 'admin'}:{user_email}"
    }

    if new_status:
        update_expr += ', #status = :status'
        expr_values[':status'] = new_status

    if notes:
        update_expr += ', notes = :notes'
        expr_values[':notes'] = notes

    try:
        attendance_table.update_item(
            Key={'attendance_id': attendance_id},
            UpdateExpression=update_expr,
            ExpressionAttributeValues=expr_values,
            ExpressionAttributeNames={'#status': 'status'} if new_status else {}
        )

        # FERPA audit log
        log_pii_access(user_email, 'unknown', 'ATTENDANCE_UPDATE', 1)

        return response(200, {'message': 'Attendance updated', 'attendance_id': attendance_id})

    except Exception as e:
        logger.error(f"Attendance update error: {e}")
        return response(500, {'error': 'Failed to update attendance'})


# =============================================================================
# BOOTHS HANDLER
# =============================================================================

def handle_get_booths(event, user_ctx):
    """
    Get list of booths for the user's school.
    Teachers see only their assigned booth.
    Admins see all booths for the school.
    """
    query_params = event.get('queryStringParameters') or {}
    requested_school = query_params.get('school_id')

    user_school_id = user_ctx['school_id']
    user_booth_id = user_ctx['booth_id']
    is_teacher = user_ctx['is_teacher']
    can_view_all = user_ctx['can_view_all_schools']

    # Determine which school to query
    if can_view_all and requested_school:
        school_id = requested_school
    else:
        school_id = user_school_id

    try:
        if is_teacher and user_booth_id:
            # Teacher sees only their booth
            result = booths_table.get_item(Key={'booth_id': user_booth_id})
            if 'Item' in result:
                booths = [result['Item']]
            else:
                booths = []
        elif school_id:
            # Query all booths for school
            result = booths_table.query(
                IndexName='school_id-index',
                KeyConditionExpression=Key('school_id').eq(school_id)
            )
            booths = result.get('Items', [])
        else:
            # Superuser with no school filter - return all booths
            result = booths_table.scan()
            booths = result.get('Items', [])

        return response(200, {'booths': booths, 'school_id': school_id})

    except Exception as e:
        logger.error(f"Booths query error: {e}")
        return response(500, {'error': 'Failed to fetch booths'})


# =============================================================================
# RESPONSE HELPER
# =============================================================================

def response(status_code, body):
    """Standard JSON API response."""
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
        },
        'body': json.dumps(body, cls=DecimalEncoder)
    }
