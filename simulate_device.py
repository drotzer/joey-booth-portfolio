import requests
import json
import random
import time

# ---------------- CONFIGURATION ----------------
# API URL from your Terraform output
API_URL = "https://ag9denwzdg.execute-api.us-east-1.amazonaws.com/prod/emotion"

# Updated to your professional Device ID
DEVICE_ID = "Kiosk 01-5000" 

# Simulated NFC Fob ID (This matches the one we'll assign to Timmy Smith)
TEST_NFC_UUID = "04:A1:B2:C3"

# ---------------- THE SIMULATION ----------------
def push_button():
    emotions = ["HAPPY", "SAD", "ANGRY", "ANXIOUS", "CALM"]
    chosen_emotion = random.choice(emotions)
    
    # The payload now includes the nfc_uuid
    payload = {
        "booth_id": DEVICE_ID,
        "emotion": chosen_emotion,
        "nfc_uuid": TEST_NFC_UUID, # <--- Added NFC simulation
        "timestamp": str(int(time.time())) # Helpful for tracking
    }
    
    print(f"🔘 {TEST_NFC_UUID} Tapped! Sending: {chosen_emotion} from {DEVICE_ID}...")
    
    try:
        response = requests.post(API_URL, json=payload)
        
        if response.status_code == 200:
            # The Cloud now replies with the Assigned School and Student Name!
            print(f"✅ Success! Cloud replied: {response.text}")
        else:
            print(f"❌ Error {response.status_code}: {response.text}")
            
    except Exception as e:
        print(f"💥 Network Error: {e}")

if __name__ == "__main__":
    # Simulate 5 student interactions
    for i in range(5):
        push_button()
        # Randomized wait time to feel more "human"
        time.sleep(random.uniform(1.0, 3.0))