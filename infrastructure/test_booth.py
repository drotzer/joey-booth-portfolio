import boto3
import requests
import time

# ==============================================================================
# CONFIGURATION (PASTE YOUR TERRAFORM OUTPUTS HERE)
# ==============================================================================
# The ID of the App Client (from 'terraform output cognito_client_id')
CLIENT_ID = "7j9fvl5gkmj01t8reh02jddbm3" 

# The URL of your API (from 'terraform output api_endpoint')
# Example: https://xyz.execute-api.us-east-1.amazonaws.com/prod/emotion
API_URL = "https://ag9denwzdg.execute-api.us-east-1.amazonaws.com/prod/emotion"

# User Credentials (The ones we created in the setup script)
USERNAME = "kiosk-001"
PASSWORD = "JoeyBooth2025!"
REGION = "us-east-1"

# ==============================================================================
# THE TEST SCRIPT
# ==============================================================================
def get_id_token():
    print(f"🔐 Authenticating as {USERNAME}...")
    client = boto3.client('cognito-idp', region_name=REGION)
    
    try:
        # This mimics exactly what the C++ chip does
        response = client.initiate_auth(
            ClientId=CLIENT_ID,
            AuthFlow='USER_PASSWORD_AUTH',
            AuthParameters={
                'USERNAME': USERNAME,
                'PASSWORD': PASSWORD
            }
        )
        token = response['AuthenticationResult']['IdToken']
        print("✅ Login Successful! Token acquired.")
        return token
    except client.exceptions.NotAuthorizedException:
        print("❌ Login Failed: Incorrect Username or Password.")
    except Exception as e:
        print(f"❌ Login Failed: {str(e)}")
    return None

def send_check_in(token, emotion):
    print(f"\n📤 Sending Emotion: '{emotion}'...")
    
    headers = {
        'Content-Type': 'application/json',
        'Authorization': token  # <--- The Security Key
    }
    
    payload = {
        'booth_id': USERNAME,
        'emotion': emotion
    }
    
    try:
        response = requests.post(API_URL, headers=headers, json=payload)
        
        if response.status_code == 200:
            print(f"✅ Success! Server responded: {response.text}")
        else:
            print(f"❌ Failed. Status: {response.status_code}")
            print(f"   Error: {response.text}")
            
    except Exception as e:
        print(f"❌ Network Error: {str(e)}")

if __name__ == "__main__":
    print("--- 🧪 STARTING JOEY BOOTH SIMULATION ---")
    
    # 1. Get the Security Token
    jwt_token = get_id_token()
    
    if jwt_token:
        # 2. TEST 1: The AI Brain (Standard Emotion)
        send_check_in(jwt_token, "Hopeful")
        
        print("   (Check CloudWatch logs to see Claude 4.5's insight!)")
        time.sleep(2)
        
        # 3. TEST 2: The Emergency Alarm (Panic Button)
        send_check_in(jwt_token, "HELP")
        print("   (Check your Email for the SNS Alert!)")
        
    print("\n--- 🏁 TEST COMPLETE ---")