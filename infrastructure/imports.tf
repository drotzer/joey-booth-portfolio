# =================================================================
# MASTER IMPORTS FILE (EVERYTHING)
# =================================================================

# --- 1. The Core Infrastructure ---

# DynamoDB
import {
  to = aws_dynamodb_table.joey_data
  id = "JoeyBooth_Events"
}

# S3 Bucket
import {
  to = aws_s3_bucket.reports_bucket
  id = "joey-booth-reports-5ff19f3f"
}

# SNS Topic
import {
  to = aws_sns_topic.alerts
  id = "arn:aws:sns:us-east-1:327416546643:JoeyBooth_Emergency_Alerts"
}

# --- 2. The Lambdas ---

import {
  to = aws_lambda_function.ingest_lambda
  id = "Joey_Ingest_Function"
}

import {
  to = aws_lambda_function.processor_lambda
  id = "Joey_Processor_Function"
}

import {
  to = aws_lambda_function.dashboard_lambda
  id = "Joey_Dashboard_Function"
}

# --- 3. The IAM Roles ---

import {
  to = aws_iam_role.ingest_role
  id = "joey_ingest_role"
}

import {
  to = aws_iam_role.processor_role
  id = "joey_processor_role"
}

# --- 4. API Gateway (The Basics) ---

# The API Itself
import {
  to = aws_apigatewayv2_api.joey_api
  id = "ag9denwzdg"  # Your API ID
}

# The Stage
import {
  to = aws_apigatewayv2_stage.prod
  id = "ag9denwzdg/prod"
}

# --- 5. API Gateway (The "Missing 5" Sub-Resources) ---

# The Authorizer (Cognito)
import {
  to = aws_apigatewayv2_authorizer.jwt_auth
  id = "ag9denwzdg/ycx3je"
}

# Ingest Integration
import {
  to = aws_apigatewayv2_integration.lambda_integration
  id = "ag9denwzdg/xt9r234"
}

# Ingest Route (POST /emotion)
import {
  to = aws_apigatewayv2_route.post_route
  id = "ag9denwzdg/3ggasq4"
}

# Dashboard Integration
import {
  to = aws_apigatewayv2_integration.dashboard_integration
  id = "ag9denwzdg/1lw0wb0"
}

# Dashboard Route (GET /reports)
import {
  to = aws_apigatewayv2_route.get_reports_route
  id = "ag9denwzdg/1c0gg1f"
}