import json
import boto3
import time
import os

# Initialize DynamoDB
dynamodb = boto3.resource('dynamodb')
# Use the environment variable, but fallback to the hardcoded name if missing
TABLE_NAME = os.environ.get('TABLE_NAME', 'JoeyBooth_Events')
table = dynamodb.Table(TABLE_NAME)

def lambda_handler(event, context):
    print("🚀 INGESTION STARTED")
    print(f"DEBUG: Using Table -> {TABLE_NAME}")
    print("DEBUG: Raw Event Received:", json.dumps(event))

    try:
        # --- 1. HANDLE THE BODY ---
        if 'body' in event:
            raw_body = event['body']
            print(f"DEBUG: Found 'body' key. Content type: {type(raw_body)}")
            
            if isinstance(raw_body, str):
                print("DEBUG: Body is a string. Parsing JSON...")
                data = json.loads(raw_body)
            else:
                print("DEBUG: Body is already JSON.")
                data = raw_body
        else:
            print("DEBUG: No 'body' key found. Assuming event IS the data.")
            data = event

        print("DEBUG: Final Parsed Data:", json.dumps(data))

        # --- 2. EXTRACT FIELDS ---
        booth_id = data.get('booth_id', 'Kiosk_Manual_Input')
        emotion = data.get('emotion', 'UNKNOWN_EMOTION')
        timestamp = data.get('timestamp', str(int(time.time())))
        details = data.get('details', 'No details provided')
        
        # 👇 NEW: Extract NFC UUID to enable student mapping 👇
        nfc_uuid = data.get('nfc_uuid', 'GUEST_NO_CARD')

        # --- 3. SAVE TO DYNAMODB ---
        item = {
            'booth_id': str(booth_id),
            'timestamp': str(timestamp), 
            'emotion': str(emotion),
            'nfc_uuid': str(nfc_uuid), # <--- Added to the write operation
            'details': str(details),
            'summary': 'Processing...' 
        }
        
        print(f"📝 Attempting to write item: {json.dumps(item)}")
        
        table.put_item(Item=item)
        
        print("✅ WRITE SUCCESSFUL! Data should be in DynamoDB now.")

        return {
            'statusCode': 200,
            'headers': {
                'Access-Control-Allow-Origin': '*',
                'Access-Control-Allow-Headers': 'Content-Type,Authorization',
                'Access-Control-Allow-Methods': 'OPTIONS,POST'
            },
            'body': json.dumps({
                'message': 'Report saved successfully', 
                'id': booth_id,
                'nfc_captured': nfc_uuid
            })
        }

    except Exception as e:
        print(f"❌ CRITICAL ERROR: {str(e)}")
        return {
            'statusCode': 500,
            'body': json.dumps({'error': str(e)})
        }