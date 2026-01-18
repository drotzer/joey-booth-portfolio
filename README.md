# Joey Booth Platform

A FERPA-compliant, multi-tenant SaaS platform for tracking student wellness and attendance in K-12 schools. Built with AWS serverless architecture and React.

## Architecture

```mermaid
flowchart TB
    subgraph Client["Client Layer"]
        Browser["React Dashboard<br/>(S3 + CloudFront)"]
        ESP32["ESP32 Kiosk<br/>(NFC Reader)"]
    end

    subgraph Auth["Authentication"]
        Cognito["AWS Cognito<br/>User Pool"]
    end

    subgraph API["API Layer"]
        APIGW["API Gateway<br/>(HTTP API v2)"]
        JWT["JWT Authorizer"]
    end

    subgraph Compute["Compute Layer"]
        Ingest["Ingest Lambda<br/>(Event Capture)"]
        Processor["Processor Lambda<br/>(Stream Handler)"]
        Dashboard["Dashboard Lambda<br/>(Reports API)"]
        Admin["Admin Lambda<br/>(User Management)"]
    end

    subgraph Data["Data Layer"]
        Events[("DynamoDB<br/>Events Table")]
        Students[("DynamoDB<br/>Student Roster")]
        Booths[("DynamoDB<br/>Booths Registry")]
        Schools[("DynamoDB<br/>Schools")]
        Attendance[("DynamoDB<br/>Attendance")]
        Stream["DynamoDB Stream"]
    end

    subgraph Notifications["Notifications"]
        SNS["SNS Topics<br/>(Alerts)"]
        SES["SES<br/>(Email)"]
    end

    Browser -->|HTTPS| APIGW
    ESP32 -->|POST /emotion| APIGW
    Browser -->|Auth| Cognito
    Cognito -->|JWT Token| JWT
    APIGW --> JWT
    JWT --> Dashboard
    JWT --> Admin
    APIGW --> Ingest
    Ingest --> Events
    Events --> Stream
    Stream --> Processor
    Processor --> Attendance
    Processor --> Students
    Dashboard --> Events
    Dashboard --> Students
    Dashboard --> Attendance
    Dashboard --> Booths
    Admin --> Schools
    Admin --> Cognito
    Admin --> SNS
    Processor --> SNS
    SNS --> SES
```

## Data Flow

```mermaid
sequenceDiagram
    participant K as ESP32 Kiosk
    participant API as API Gateway
    participant I as Ingest Lambda
    participant DB as DynamoDB
    participant S as Stream
    participant P as Processor Lambda
    participant A as Attendance Table

    K->>API: POST /emotion {booth_id, emotion, nfc_uuid}
    API->>I: Invoke
    I->>DB: PutItem (Events)
    DB->>S: Stream Event (INSERT)
    S->>P: Trigger
    P->>DB: Lookup booth (school_id)
    P->>DB: Lookup student (name)
    P->>DB: Update event with enriched data
    P->>A: Create attendance record
```

## Features

### Multi-Tenant Architecture
- **School Isolation**: Each school's data is completely isolated via `school_id` partition
- **Role-Based Access Control**: Superuser, Support, School Admin, Teacher, User roles
- **Booth Assignment**: Teachers can be assigned to specific classroom kiosks

### FERPA Compliance
- **PII Protection**: Student names stored separately from event logs
- **Audit Logging**: All PII access logged to CloudWatch
- **Point-in-Time Recovery**: Enabled on all DynamoDB tables
- **Deletion Protection**: Prevents accidental data loss

### Attendance Tracking
- **Automatic Check-in**: NFC tap creates attendance record
- **Configurable Thresholds**: Per-school tardy/absent times
- **Manual Override**: Teachers can mark students present/absent/excused
- **Timezone Support**: Per-school timezone configuration

### Real-Time Dashboard
- **Live Emotion Heatmap**: Visual grid of recent check-ins
- **Event Logs**: Searchable, filterable activity feed
- **Attendance Reports**: Daily summaries with CSV export
- **Student Management**: Roster upload and NFC mapping

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | React, AWS Amplify UI, Lucide Icons |
| Hosting | S3, CloudFront (CDN) |
| API | API Gateway HTTP API v2 |
| Auth | Cognito User Pools, JWT |
| Compute | Lambda (Python 3.9) |
| Database | DynamoDB (On-Demand) |
| IaC | Terraform |
| Notifications | SNS, SES |

## Project Structure

```
joey-booth/
├── frontend/                 # React dashboard
│   ├── src/
│   │   ├── App.js           # Main app with routing
│   │   ├── AdminPanel.js    # User/school management
│   │   ├── Attendance.js    # Attendance tracking UI
│   │   ├── HeatmapGrid.js   # Live emotion visualization
│   │   ├── LogTable.js      # Event log viewer
│   │   ├── Settings.js      # School configuration
│   │   └── aws-exports.js   # Amplify config (update after deploy)
│   └── package.json
│
├── infrastructure/           # Terraform + Lambda code
│   ├── main.tf              # Core AWS resources
│   ├── frontend.tf          # S3 + CloudFront
│   ├── ingest.py            # Event capture Lambda
│   ├── processor.py         # Stream processing Lambda
│   ├── dashboard.py         # Reports API Lambda
│   └── admin.py             # Admin operations Lambda
│
├── admin_tools/             # Bulk upload utilities
│   ├── bulk_upload.py       # CSV import script
│   └── *.csv                # Sample data files
│
├── scripts/                 # Deployment scripts
│   ├── deploy.sh            # Linux/Mac deploy
│   └── deploy.ps1           # Windows deploy
│
└── DEPLOYMENT.md            # Detailed deployment guide
```

## Quick Start

### Prerequisites
- AWS CLI configured with appropriate credentials
- Terraform >= 1.0
- Node.js >= 18

### 1. Deploy Infrastructure

```bash
cd infrastructure

# Update main.tf with your values:
# - profile = "your-aws-profile"
# - S3 bucket name (must be globally unique)
# - SNS email endpoints

terraform init
terraform apply
```

### 2. Configure Frontend

Update `frontend/src/aws-exports.js` with Terraform outputs:

```javascript
const awsConfig = {
    Auth: {
        region: "us-east-1",
        userPoolId: "YOUR_USER_POOL_ID",      // terraform output cognito_user_pool_id
        userPoolWebClientId: "YOUR_CLIENT_ID", // terraform output cognito_client_id
    },
    API: {
        endpoints: [{
            name: "JoeyAPI",
            endpoint: "YOUR_API_ENDPOINT",     // terraform output api_endpoint
            region: "us-east-1"
        }]
    }
};
```

### 3. Deploy Frontend

```bash
# Windows
.\scripts\deploy.ps1

# Linux/Mac
./scripts/deploy.sh
```

### 4. Create First User

```bash
aws cognito-idp admin-create-user \
    --user-pool-id YOUR_POOL_ID \
    --username admin \
    --user-attributes Name=email,Value=you@example.com \
                      Name=custom:role,Value=superuser \
    --temporary-password "TempPass123!" \
    --profile your-aws-profile
```

## Role Permissions

| Role | View Own School | View All Schools | Manage Users | Manage Booths | Delete Users |
|------|-----------------|------------------|--------------|---------------|--------------|
| User | ✓ | - | - | - | - |
| Teacher | ✓ (own booth) | - | - | - | - |
| School Admin | ✓ | - | ✓ (own school) | ✓ (own school) | - |
| Support | ✓ | ✓ | ✓ | ✓ | - |
| Superuser | ✓ | ✓ | ✓ | ✓ | ✓ |

## Cost Estimate

| Resource | Monthly Cost |
|----------|--------------|
| DynamoDB (On-Demand) | ~$1-5 |
| Lambda | ~$0 (free tier) |
| API Gateway | ~$1-3 |
| S3 + CloudFront | ~$1-3 |
| Cognito | ~$0 (free tier for <50k MAU) |
| **Total** | **~$3-12/month** |

## Security Considerations

- All API endpoints require JWT authentication (except kiosk ingest)
- Superuser emails are whitelisted in code (cannot be deleted)
- User deletion requires email confirmation workflow
- CORS configured for dashboard domain only
- All data encrypted at rest (DynamoDB default)
- HTTPS enforced via CloudFront

## License

MIT
