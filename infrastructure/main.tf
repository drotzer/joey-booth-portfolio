terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.4.2"
    }
  }
}

provider "aws" {
  region  = "us-east-1"
  profile = "your-aws-profile"  # Replace with your AWS CLI profile name
}

# =============================================================================
# 1. STORAGE & DATABASE
# =============================================================================

# --- A. Events Table (Logs) ---
# FERPA: This table contains NO PII - only pseudonymous nfc_uuid
resource "aws_dynamodb_table" "joey_data" {
  name             = "JoeyBooth_Events"
  billing_mode     = "PAY_PER_REQUEST"
  hash_key         = "booth_id"
  range_key        = "timestamp"
  stream_enabled   = true
  stream_view_type = "NEW_AND_OLD_IMAGES"

  attribute {
    name = "booth_id"
    type = "S"
  }

  attribute {
    name = "timestamp"
    type = "S"
  }

  # GSI for multi-tenant queries by school_id
  attribute {
    name = "school_id"
    type = "S"
  }

  global_secondary_index {
    name            = "school_id-index"
    hash_key        = "school_id"
    range_key       = "timestamp"
    projection_type = "ALL"
  }

  deletion_protection_enabled = true
  point_in_time_recovery { enabled = true }
}

# --- B. Inventory Table (SaaS Context) ---
resource "aws_dynamodb_table" "inventory" {
  name         = "JoeyInventory"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "booth_id"

  attribute {
    name = "booth_id"
    type = "S"
  }

  deletion_protection_enabled = true
  point_in_time_recovery { enabled = true }
}

# --- C. Student Roster Table (NFC Mapping) ---
# FERPA: This table contains PII - access must be logged and tenant-isolated
resource "aws_dynamodb_table" "student_roster" {
  name         = "JoeyStudentRoster"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "nfc_uuid"

  attribute {
    name = "nfc_uuid"
    type = "S"
  }

  # GSI for batch lookups by school
  attribute {
    name = "school_id"
    type = "S"
  }

  global_secondary_index {
    name            = "school_id-index"
    hash_key        = "school_id"
    projection_type = "ALL"
  }

  deletion_protection_enabled = true
  point_in_time_recovery { enabled = true }
}

# --- D. Schools Table (Multi-tenant Registry) ---
resource "aws_dynamodb_table" "schools" {
  name         = "JoeySchools"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "school_id"

  attribute {
    name = "school_id"
    type = "S"
  }

  deletion_protection_enabled = true
  point_in_time_recovery { enabled = true }
}

# --- E. Pending Deletions Table (Admin approval workflow) ---
resource "aws_dynamodb_table" "pending_deletions" {
  name         = "JoeyPendingDeletions"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "deletion_token"

  attribute {
    name = "deletion_token"
    type = "S"
  }

  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }

  point_in_time_recovery { enabled = true }
}

# --- F. Booths Table (Kiosk Registry) ---
resource "aws_dynamodb_table" "booths" {
  name         = "JoeyBooths"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "booth_id"

  attribute {
    name = "booth_id"
    type = "S"
  }

  attribute {
    name = "school_id"
    type = "S"
  }

  attribute {
    name = "teacher_username"
    type = "S"
  }

  global_secondary_index {
    name            = "school_id-index"
    hash_key        = "school_id"
    projection_type = "ALL"
  }

  global_secondary_index {
    name            = "teacher-index"
    hash_key        = "teacher_username"
    projection_type = "ALL"
  }

  deletion_protection_enabled = true
  point_in_time_recovery { enabled = true }
}

# --- G. Attendance Table ---
resource "aws_dynamodb_table" "attendance" {
  name         = "JoeyAttendance"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "attendance_id"

  attribute {
    name = "attendance_id"
    type = "S"
  }

  attribute {
    name = "school_id"
    type = "S"
  }

  attribute {
    name = "date"
    type = "S"
  }

  attribute {
    name = "booth_id"
    type = "S"
  }

  attribute {
    name = "nfc_uuid"
    type = "S"
  }

  global_secondary_index {
    name            = "school_date-index"
    hash_key        = "school_id"
    range_key       = "date"
    projection_type = "ALL"
  }

  global_secondary_index {
    name            = "booth_date-index"
    hash_key        = "booth_id"
    range_key       = "date"
    projection_type = "ALL"
  }

  global_secondary_index {
    name            = "student-index"
    hash_key        = "nfc_uuid"
    range_key       = "date"
    projection_type = "ALL"
  }

  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }

  deletion_protection_enabled = true
  point_in_time_recovery { enabled = true }
}

# --- H. S3 Bucket (Reports) ---
resource "aws_s3_bucket" "reports_bucket" {
  bucket = "joey-booth-reports-UNIQUE-SUFFIX"  # Replace with a globally unique bucket name
}

# =============================================================================
# 2. MESSAGING & ALERTS (SNS)
# =============================================================================

resource "aws_sns_topic" "alerts" {
  name = "JoeyBooth_Emergency_Alerts"
}

resource "aws_sns_topic_subscription" "admin_alert" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = "your-admin-email@example.com"  # Replace with your admin email
}

# SNS topic for admin user deletion approval requests
resource "aws_sns_topic" "admin_deletion_alerts" {
  name = "JoeyBooth_Admin_Deletion_Alerts"
}

resource "aws_sns_topic_subscription" "superuser_deletion_alert" {
  topic_arn = aws_sns_topic.admin_deletion_alerts.arn
  protocol  = "email"
  endpoint  = "your-admin-email@example.com"  # Replace with your superuser email
}

# =============================================================================
# 3. IAM ROLES & POLICIES
# =============================================================================

resource "aws_iam_role" "ingest_role" {
  name = "joey_ingest_role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "ingest_policy" {
  name = "joey_ingest_policy"
  role = aws_iam_role.ingest_role.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:PutItem",
          "logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"
        ]
        Resource = [
          aws_dynamodb_table.joey_data.arn,
          "arn:aws:logs:*:*:*"
        ]
      }
    ]
  })
}

resource "aws_iam_role" "processor_role" {
  name = "joey_processor_role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "processor_policy" {
  name = "joey_processor_policy"
  role = aws_iam_role.processor_role.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:GetRecords", "dynamodb:GetShardIterator",
          "dynamodb:DescribeStream", "dynamodb:ListStreams",
          "dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:Scan", "dynamodb:Query",
          "dynamodb:UpdateItem"
        ]
        Resource = [
          aws_dynamodb_table.joey_data.arn,
          aws_dynamodb_table.joey_data.stream_arn,
          aws_dynamodb_table.inventory.arn,
          aws_dynamodb_table.student_roster.arn,
          aws_dynamodb_table.booths.arn,
          "${aws_dynamodb_table.booths.arn}/index/*",
          aws_dynamodb_table.attendance.arn,
          "${aws_dynamodb_table.attendance.arn}/index/*",
          aws_dynamodb_table.schools.arn
        ]
      },
      {
        Effect = "Allow"
        Action = ["bedrock:InvokeModel"]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = ["sns:Publish"]
        Resource = aws_sns_topic.alerts.arn
      },
      {
        Effect = "Allow"
        Action = ["ses:SendEmail", "ses:SendRawEmail"]
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "arn:aws:logs:*:*:*"
      }
    ]
  })
}

# --- Admin Lambda Role (for superuser operations) ---
resource "aws_iam_role" "admin_role" {
  name = "joey_admin_role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = { Service = "lambda.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "admin_policy" {
  name = "joey_admin_policy"
  role = aws_iam_role.admin_role.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:Scan",
          "dynamodb:Query", "dynamodb:UpdateItem", "dynamodb:DeleteItem"
        ]
        Resource = [
          aws_dynamodb_table.schools.arn,
          aws_dynamodb_table.pending_deletions.arn,
          aws_dynamodb_table.student_roster.arn,
          "${aws_dynamodb_table.student_roster.arn}/index/*",
          aws_dynamodb_table.booths.arn,
          "${aws_dynamodb_table.booths.arn}/index/*",
          aws_dynamodb_table.attendance.arn,
          "${aws_dynamodb_table.attendance.arn}/index/*"
        ]
      },
      {
        Effect = "Allow"
        Action = [
          "cognito-idp:AdminCreateUser",
          "cognito-idp:AdminDeleteUser",
          "cognito-idp:AdminGetUser",
          "cognito-idp:AdminUpdateUserAttributes",
          "cognito-idp:AdminResetUserPassword",
          "cognito-idp:ListUsers",
          "cognito-idp:AdminDisableUser",
          "cognito-idp:AdminEnableUser"
        ]
        Resource = aws_cognito_user_pool.joey_pool.arn
      },
      {
        Effect = "Allow"
        Action = ["sns:Publish"]
        Resource = aws_sns_topic.admin_deletion_alerts.arn
      },
      {
        Effect = "Allow"
        Action = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = "arn:aws:logs:*:*:*"
      }
    ]
  })
}

# =============================================================================
# 4. LAMBDA FUNCTIONS
# =============================================================================

data "archive_file" "ingest_zip" {
  type        = "zip"
  source_file = "ingest.py"
  output_path = "ingest.zip"
}

resource "aws_lambda_function" "ingest_lambda" {
  filename         = "ingest.zip"
  function_name    = "Joey_Ingest_Function"
  role             = aws_iam_role.ingest_role.arn
  handler          = "ingest.lambda_handler"
  runtime          = "python3.9"
  source_code_hash = data.archive_file.ingest_zip.output_base64sha256
  
  environment {
    variables = {
      TABLE_NAME = aws_dynamodb_table.joey_data.name
    }
  }
}

data "archive_file" "processor_zip" {
  type        = "zip"
  source_file = "processor.py"
  output_path = "processor.zip"
}

resource "aws_lambda_function" "processor_lambda" {
  filename         = "processor.zip"
  function_name    = "Joey_Processor_Function"
  role             = aws_iam_role.processor_role.arn
  handler          = "processor.lambda_handler"
  runtime          = "python3.9"
  source_code_hash = data.archive_file.processor_zip.output_base64sha256
  
  environment {
    variables = {
      SNS_TOPIC_ARN        = aws_sns_topic.alerts.arn
      joey_booth_reports   = aws_s3_bucket.reports_bucket.bucket
      TABLE_NAME           = aws_dynamodb_table.joey_data.name
      INVENTORY_TABLE_NAME = aws_dynamodb_table.inventory.name
      STUDENT_TABLE_NAME   = aws_dynamodb_table.student_roster.name
      BOOTHS_TABLE_NAME    = aws_dynamodb_table.booths.name
      ATTENDANCE_TABLE     = aws_dynamodb_table.attendance.name
      SCHOOLS_TABLE        = aws_dynamodb_table.schools.name
    }
  }
}

resource "aws_lambda_event_source_mapping" "stream_trigger" {
  event_source_arn  = aws_dynamodb_table.joey_data.stream_arn
  function_name     = aws_lambda_function.processor_lambda.arn
  starting_position = "LATEST"
}

data "archive_file" "dashboard_zip" {
  type        = "zip"
  source_file = "dashboard.py"
  output_path = "dashboard.zip"
}

resource "aws_lambda_function" "dashboard_lambda" {
  filename         = "dashboard.zip"
  function_name    = "Joey_Dashboard_Function"
  role             = aws_iam_role.processor_role.arn
  handler          = "dashboard.lambda_handler"
  runtime          = "python3.9"
  source_code_hash = data.archive_file.dashboard_zip.output_base64sha256

  environment {
    variables = {
      REPORTS_BUCKET     = aws_s3_bucket.reports_bucket.id
      TABLE_NAME         = aws_dynamodb_table.joey_data.name
      BOOTHS_TABLE       = aws_dynamodb_table.booths.name
      ATTENDANCE_TABLE   = aws_dynamodb_table.attendance.name
      STUDENT_TABLE      = aws_dynamodb_table.student_roster.name
      SCHOOLS_TABLE      = aws_dynamodb_table.schools.name
    }
  }
}

# --- Admin Lambda (Superuser operations) ---
data "archive_file" "admin_zip" {
  type        = "zip"
  source_file = "admin.py"
  output_path = "admin.zip"
}

resource "aws_lambda_function" "admin_lambda" {
  filename         = "admin.zip"
  function_name    = "Joey_Admin_Function"
  role             = aws_iam_role.admin_role.arn
  handler          = "admin.lambda_handler"
  runtime          = "python3.9"
  source_code_hash = data.archive_file.admin_zip.output_base64sha256
  timeout          = 30

  environment {
    variables = {
      SCHOOLS_TABLE      = aws_dynamodb_table.schools.name
      DELETIONS_TABLE    = aws_dynamodb_table.pending_deletions.name
      STUDENT_TABLE      = aws_dynamodb_table.student_roster.name
      BOOTHS_TABLE       = aws_dynamodb_table.booths.name
      ATTENDANCE_TABLE   = aws_dynamodb_table.attendance.name
      USER_POOL_ID       = aws_cognito_user_pool.joey_pool.id
      DELETION_SNS_TOPIC = aws_sns_topic.admin_deletion_alerts.arn
      API_BASE_URL       = aws_apigatewayv2_api.joey_api.api_endpoint
    }
  }
}

# =============================================================================
# 5. SECURITY (COGNITO)
# =============================================================================

resource "aws_cognito_user_pool" "joey_pool" {
  name = "JoeyBooth_Users"

  alias_attributes         = ["email"]
  auto_verified_attributes = ["email"]

  # ADMIN-ONLY signup - disable self-registration
  admin_create_user_config {
    allow_admin_create_user_only = true

    invite_message_template {
      email_subject = "Welcome to Joey Booth - Your Account Has Been Created"
      email_message = "Hello {username},\n\nYour Joey Booth account has been created.\n\nTemporary password: {####}\n\nPlease login at your school's dashboard and change your password.\n\nBest regards,\nJoey Booth Team"
      sms_message   = "Your Joey Booth username is {username}. Temp password: {####}"
    }
  }

  password_policy {
    minimum_length    = 8
    require_lowercase = true
    require_numbers   = true
    require_uppercase = true
    require_symbols   = true
  }

  schema {
    attribute_data_type = "String"
    name                = "school_id"
    required            = false
    mutable             = true

    string_attribute_constraints {
      min_length = 1
      max_length = 256
    }
  }

  schema {
    attribute_data_type = "String"
    name                = "role"
    required            = false
    mutable             = true

    string_attribute_constraints {
      min_length = 1
      max_length = 50
    }
  }

  schema {
    attribute_data_type = "String"
    name                = "booth_id"
    required            = false
    mutable             = true

    string_attribute_constraints {
      min_length = 1
      max_length = 256
    }
  }
}

resource "aws_cognito_user_pool_client" "kiosk_client" {
  name = "JoeyBooth_Kiosk_Hardware"
  user_pool_id = aws_cognito_user_pool.joey_pool.id
  
  explicit_auth_flows = [
    "ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH", "ALLOW_USER_PASSWORD_AUTH"
  ]
}

# =============================================================================
# 6. API GATEWAY (HTTP V2)
# =============================================================================

resource "aws_apigatewayv2_api" "joey_api" {
  name          = "Joey_Booth_API"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = ["*"]
    allow_methods = ["POST", "GET", "DELETE", "PUT", "OPTIONS"]
    allow_headers = ["content-type", "authorization"]
  }
}

resource "aws_apigatewayv2_stage" "prod" {
  api_id      = aws_apigatewayv2_api.joey_api.id
  name        = "prod"
  auto_deploy = true
}

resource "aws_apigatewayv2_authorizer" "jwt_auth" {
  api_id           = aws_apigatewayv2_api.joey_api.id
  authorizer_type  = "JWT"
  identity_sources = ["$request.header.Authorization"]
  name             = "CognitoAuthorizer"

  jwt_configuration {
    audience = [aws_cognito_user_pool_client.kiosk_client.id]
    issuer   = "https://cognito-idp.us-east-1.amazonaws.com/${aws_cognito_user_pool.joey_pool.id}"
  }
}

resource "aws_apigatewayv2_integration" "lambda_integration" {
  api_id           = aws_apigatewayv2_api.joey_api.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.ingest_lambda.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "post_route" {
  api_id    = aws_apigatewayv2_api.joey_api.id
  route_key = "POST /emotion"
  target    = "integrations/${aws_apigatewayv2_integration.lambda_integration.id}"
  authorization_type = "NONE"
}

resource "aws_lambda_permission" "api_gw" {
  statement_id  = "AllowExecutionFromAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.ingest_lambda.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.joey_api.execution_arn}/*/*"
}

resource "aws_apigatewayv2_integration" "dashboard_integration" {
  api_id           = aws_apigatewayv2_api.joey_api.id
  integration_type = "AWS_PROXY"
  integration_uri  = aws_lambda_function.dashboard_lambda.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "get_reports_route" {
  api_id    = aws_apigatewayv2_api.joey_api.id
  route_key = "GET /reports"
  target    = "integrations/${aws_apigatewayv2_integration.dashboard_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_lambda_permission" "api_gw_dashboard" {
  statement_id  = "AllowExecutionFromAPIGatewayDashboard"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.dashboard_lambda.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.joey_api.execution_arn}/*/*"
}

# --- Admin API Integration ---
resource "aws_apigatewayv2_integration" "admin_integration" {
  api_id                 = aws_apigatewayv2_api.joey_api.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.admin_lambda.invoke_arn
  payload_format_version = "2.0"
}

# Admin routes (all require JWT auth)
resource "aws_apigatewayv2_route" "admin_schools_get" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "GET /admin/schools"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_schools_post" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "POST /admin/schools"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_users_get" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "GET /admin/users"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_users_post" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "POST /admin/users"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_users_delete" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "DELETE /admin/users/{username}"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_users_put" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "PUT /admin/users/{username}"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_users_reset" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "POST /admin/users/{username}/reset-password"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

# Public route for deletion confirmation (no auth - uses token)
resource "aws_apigatewayv2_route" "admin_confirm_deletion" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "GET /admin/confirm-deletion/{token}"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "NONE"
}

resource "aws_lambda_permission" "api_gw_admin" {
  statement_id  = "AllowExecutionFromAPIGatewayAdmin"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.admin_lambda.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.joey_api.execution_arn}/*/*"
}

# --- Booth Management Routes (Admin Lambda) ---
resource "aws_apigatewayv2_route" "admin_booths_get" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "GET /admin/booths"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_booths_post" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "POST /admin/booths"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_booths_put" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "PUT /admin/booths/{booth_id}"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "admin_booths_delete" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "DELETE /admin/booths/{booth_id}"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

# --- School Settings Route (Admin Lambda) ---
resource "aws_apigatewayv2_route" "admin_school_settings" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "PUT /admin/schools/{school_id}/settings"
  target             = "integrations/${aws_apigatewayv2_integration.admin_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

# --- Attendance Routes (Dashboard Lambda) ---
resource "aws_apigatewayv2_route" "attendance_get" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "GET /attendance"
  target             = "integrations/${aws_apigatewayv2_integration.dashboard_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

resource "aws_apigatewayv2_route" "attendance_put" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "PUT /attendance"
  target             = "integrations/${aws_apigatewayv2_integration.dashboard_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

# --- Booths List Route for Dashboard (read-only for teachers) ---
resource "aws_apigatewayv2_route" "booths_get" {
  api_id             = aws_apigatewayv2_api.joey_api.id
  route_key          = "GET /booths"
  target             = "integrations/${aws_apigatewayv2_integration.dashboard_integration.id}"
  authorization_type = "JWT"
  authorizer_id      = aws_apigatewayv2_authorizer.jwt_auth.id
}

# =============================================================================
# 7. OUTPUTS
# =============================================================================

output "api_endpoint" {
  value = "${aws_apigatewayv2_api.joey_api.api_endpoint}/prod/emotion"
}

output "cognito_user_pool_id" {
  value = aws_cognito_user_pool.joey_pool.id
}

output "cognito_client_id" {
  value = aws_cognito_user_pool_client.kiosk_client.id
}