import boto3
import csv
import sys

# --- CONFIGURATION ---
REGION = "us-east-1"
PROFILE = "joey-booth"

# Table Names
INVENTORY_TABLE = "JoeyInventory"
STUDENT_TABLE = "JoeyStudentRoster"

def upload_data(file_path):
    # 1. Connect to AWS
    session = boto3.Session(profile_name=PROFILE, region_name=REGION)
    dynamodb = session.resource('dynamodb')
    
    try:
        with open(file_path, mode='r', encoding='utf-8') as file:
            reader = csv.DictReader(file)
            headers = reader.fieldnames
            rows = list(reader)

            # 2. AUTO-DETECT TABLE
            if 'device_id' in headers:
                target_table = dynamodb.Table(INVENTORY_TABLE)
                mode = "KIOSK"
                print(f"📦 Detected Kiosk List. Uploading to {INVENTORY_TABLE}...")
            elif 'nfc_uuid' in headers:
                target_table = dynamodb.Table(STUDENT_TABLE)
                mode = "STUDENT"
                print(f"👤 Detected Student Roster. Uploading to {STUDENT_TABLE}...")
            else:
                print("❌ Error: CSV headers must contain 'device_id' or 'nfc_uuid'")
                return

            # 3. BATCH UPLOAD
            with target_table.batch_writer() as batch:
                for row in rows:
                    if mode == "KIOSK":
                        item = {
                            'booth_id': row['device_id'].strip(),
                            'school_id': row['school_id'].strip(),
                            'friendly_name': row['location_name'].strip()
                        }
                    else:
                        item = {
                            'nfc_uuid': row['nfc_uuid'].strip(),
                            'student_name': row['student_name'].strip(),
                            'school_id': row['school_id'].strip()
                        }
                    
                    batch.put_item(Item=item)
                    print(f"   -> Synced: {list(item.values())[1]} ({list(item.values())[0]})")

            print(f"\n✅ SUCCESS: {len(rows)} records uploaded to the cloud.")

    except Exception as e:
        print(f"❌ ERROR: {str(e)}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python bulk_upload.py <filename.csv>")
    else:
        upload_data(sys.argv[1])