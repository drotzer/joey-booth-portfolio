import boto3
import time
import json

# --- CONFIGURATION ---
# REPLACE THIS with your actual input bucket name!
# (Check Terraform output 'input_bucket_name' or AWS Console)
BUCKET_NAME = "joey-booth-reports-5ff19f3f" 
REGION = "us-east-1"

def simulate_incident():
    s3 = boto3.client('s3', region_name=REGION)
    
    # 1. Create a fake "incident" (simulating a student check-in)
    timestamp = int(time.time())
    filename = f"incident_{timestamp}.txt"
    
    # The "Transcript" the AI will analyze
    dummy_content = """
    Student Name: Alex Johnson
    Grade: 10th
    Incident: I was sent to the office because I was caught vaping in the bathroom.
    Context: I was stressed about my math test and made a bad choice. I handed the device to the teacher immediately.
    """
    
    print(f"🚀 Simulating button press...")
    print(f"📄 Creating file: {filename}")
    
    # 2. Upload to S3 (This triggers the Lambda!)
    try:
        s3.put_object(
            Bucket=BUCKET_NAME,
            Key=filename,
            Body=dummy_content
        )
        print("✅ Upload successful!")
        print("⏳ The AI is now analyzing the report... (Check your Dashboard in 10 seconds)")
    except Exception as e:
        print(f"❌ Error uploading to S3: {e}")
        print("DOUBLE CHECK: Did you update the BUCKET_NAME at the top of this script?")

if __name__ == "__main__":
    simulate_incident()