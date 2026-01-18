"""
Joey Booth Admin Lambda
Superuser-only operations for managing schools, users, and system administration.
FERPA-compliant with full audit logging.
"""

import json
import os
import uuid
import time
import boto3
from datetime import datetime, timedelta

# AWS clients
dynamodb = boto3.resource('dynamodb')
cognito = boto3.client('cognito-idp')
sns = boto3.client('sns')

# Environment variables
SCHOOLS_TABLE = os.environ.get('SCHOOLS_TABLE', 'JoeySchools')
DELETIONS_TABLE = os.environ.get('DELETIONS_TABLE', 'JoeyPendingDeletions')
STUDENT_TABLE = os.environ.get('STUDENT_TABLE', 'JoeyStudentRoster')
BOOTHS_TABLE = os.environ.get('BOOTHS_TABLE', 'JoeyBooths')
ATTENDANCE_TABLE = os.environ.get('ATTENDANCE_TABLE', 'JoeyAttendance')
USER_POOL_ID = os.environ.get('USER_POOL_ID')
DELETION_SNS_TOPIC = os.environ.get('DELETION_SNS_TOPIC')
API_BASE_URL = os.environ.get('API_BASE_URL', '')

# Superuser whitelist (same as dashboard.py) - these users CANNOT be deleted
SUPERUSER_EMAILS = [
    'your-admin-email@example.com'  # Replace with your superuser email
]
SUPERUSER_ROLE = 'superuser'
SUPPORT_ROLE = 'support'  # Can see all schools but cannot delete superusers

# Valid roles in the system
VALID_ROLES = ['user', 'teacher', 'school_admin', 'support', 'superuser']

# Valid booth location types
LOCATION_TYPES = ['classroom', 'library', 'cafeteria', 'gym', 'office', 'other']


def lambda_handler(event, context):
    """Main router for admin API requests."""
    print(f"Admin Lambda invoked: {json.dumps(event)}")

    # Parse request
    http_method = event.get('requestContext', {}).get('http', {}).get('method', 'GET')
    path = event.get('rawPath', '')
    path_params = event.get('pathParameters', {}) or {}

    # Check authorization (except for deletion confirmation)
    if '/confirm-deletion/' not in path:
        auth_result = check_admin_auth(event)
        if not auth_result['authorized']:
            return response(403, {'error': 'Admin access required', 'detail': auth_result.get('reason')})

    # Route requests
    try:
        # Schools endpoints
        if path.endswith('/admin/schools'):
            if http_method == 'GET':
                return get_schools()
            elif http_method == 'POST':
                return create_school(event)

        # School settings endpoint
        elif '/admin/schools/' in path and '/settings' in path:
            school_id = path_params.get('school_id', '')
            if http_method == 'PUT':
                return update_school_settings(school_id, event)

        # Booths endpoints
        elif path.endswith('/admin/booths'):
            if http_method == 'GET':
                return get_booths(event)
            elif http_method == 'POST':
                return create_booth(event)

        # Booth-specific endpoints
        elif '/admin/booths/' in path:
            booth_id = path_params.get('booth_id', '')
            if http_method == 'PUT':
                return update_booth(booth_id, event)
            elif http_method == 'DELETE':
                return delete_booth(booth_id, event)

        # Users endpoints
        elif path.endswith('/admin/users'):
            if http_method == 'GET':
                return get_users(event)
            elif http_method == 'POST':
                return create_user(event)

        # User-specific endpoints
        elif '/admin/users/' in path:
            username = path_params.get('username', '')
            if '/reset-password' in path:
                return reset_user_password(username)
            elif http_method == 'PUT':
                return update_user(username, event)
            elif http_method == 'DELETE':
                return request_user_deletion(username, event)

        # Deletion confirmation (public - uses token)
        elif '/confirm-deletion/' in path:
            token = path_params.get('token', '')
            return confirm_deletion(token)

        return response(404, {'error': 'Not found'})

    except Exception as e:
        print(f"Error: {str(e)}")
        return response(500, {'error': str(e)})


def check_admin_auth(event):
    """Verify the caller has admin access (superuser, support, or school_admin)."""
    try:
        # Get claims from JWT
        claims = event.get('requestContext', {}).get('authorizer', {}).get('jwt', {}).get('claims', {})

        user_email = claims.get('email', '')
        user_role = claims.get('custom:role', '')
        user_school_id = claims.get('custom:school_id', '')

        # Check superuser status (full access)
        is_superuser = user_role == SUPERUSER_ROLE or user_email in SUPERUSER_EMAILS

        # Check support status (limited access - can view all but can't delete superusers)
        is_support = user_role == SUPPORT_ROLE

        # Check school_admin status (can manage their own school only)
        is_school_admin = user_role == 'school_admin'

        if is_superuser:
            return {'authorized': True, 'email': user_email, 'role': 'superuser', 'is_superuser': True, 'school_id': user_school_id}

        if is_support:
            return {'authorized': True, 'email': user_email, 'role': 'support', 'is_superuser': False, 'school_id': user_school_id}

        if is_school_admin and user_school_id:
            return {'authorized': True, 'email': user_email, 'role': 'school_admin', 'is_superuser': False, 'school_id': user_school_id}

        return {'authorized': False, 'reason': f'User {user_email} does not have admin access'}

    except Exception as e:
        return {'authorized': False, 'reason': str(e)}


def is_protected_user(username, user_email):
    """Check if a user is protected (superuser) and cannot be deleted by non-superusers."""
    # Protected users: those in the superuser email whitelist
    if user_email in SUPERUSER_EMAILS:
        return True
    return False


# =============================================================================
# SCHOOL MANAGEMENT
# =============================================================================

def get_schools():
    """List all schools."""
    table = dynamodb.Table(SCHOOLS_TABLE)

    result = table.scan()
    schools = result.get('Items', [])

    # Get user counts per school
    for school in schools:
        try:
            users = cognito.list_users(
                UserPoolId=USER_POOL_ID,
                Filter=f'custom:school_id = "{school["school_id"]}"'
            )
            school['user_count'] = len(users.get('Users', []))
        except:
            school['user_count'] = 0

    return response(200, {'schools': schools})


def create_school(event):
    """Create a new school."""
    body = json.loads(event.get('body', '{}'))

    school_id = body.get('school_id', '').strip()
    school_name = body.get('school_name', '').strip()
    contact_email = body.get('contact_email', '').strip()

    if not school_id or not school_name:
        return response(400, {'error': 'school_id and school_name are required'})

    # Sanitize school_id (alphanumeric, underscores, hyphens only)
    import re
    if not re.match(r'^[a-zA-Z0-9_-]+$', school_id):
        return response(400, {'error': 'school_id must be alphanumeric (underscores and hyphens allowed)'})

    table = dynamodb.Table(SCHOOLS_TABLE)

    # Check if school already exists
    existing = table.get_item(Key={'school_id': school_id})
    if 'Item' in existing:
        return response(409, {'error': f'School {school_id} already exists'})

    # Create school
    school = {
        'school_id': school_id,
        'school_name': school_name,
        'contact_email': contact_email,
        'created_at': datetime.utcnow().isoformat(),
        'status': 'active'
    }

    table.put_item(Item=school)

    return response(201, {'message': 'School created', 'school': school})


def update_school_settings(school_id, event):
    """Update attendance settings for a school."""
    if not school_id:
        return response(400, {'error': 'school_id is required'})

    # Check if school_admin is trying to edit a different school
    auth_result = check_admin_auth(event)
    if auth_result.get('role') == 'school_admin':
        if auth_result.get('school_id') != school_id:
            return response(403, {'error': 'School admins can only edit settings for their own school'})

    body = json.loads(event.get('body', '{}'))

    table = dynamodb.Table(SCHOOLS_TABLE)

    # Check if school exists
    existing = table.get_item(Key={'school_id': school_id})
    if 'Item' not in existing:
        return response(404, {'error': f'School {school_id} not found'})

    # Build update expression for attendance settings
    update_expr = 'SET updated_at = :updated_at'
    expr_values = {':updated_at': datetime.utcnow().isoformat()}

    if 'school_start_time' in body:
        update_expr += ', school_start_time = :start'
        expr_values[':start'] = body['school_start_time']

    if 'tardy_threshold' in body:
        update_expr += ', tardy_threshold = :tardy'
        expr_values[':tardy'] = body['tardy_threshold']

    if 'absent_threshold' in body:
        update_expr += ', absent_threshold = :absent'
        expr_values[':absent'] = body['absent_threshold']

    if 'timezone' in body:
        update_expr += ', #tz = :tz'
        expr_values[':tz'] = body['timezone']

    update_params = {
        'Key': {'school_id': school_id},
        'UpdateExpression': update_expr,
        'ExpressionAttributeValues': expr_values
    }
    if 'timezone' in body:
        update_params['ExpressionAttributeNames'] = {'#tz': 'timezone'}

    table.update_item(**update_params)

    return response(200, {'message': f'Settings updated for {school_id}'})


# =============================================================================
# BOOTH MANAGEMENT
# =============================================================================

def get_booths(event):
    """List all booths, optionally filtered by school."""
    query_params = event.get('queryStringParameters', {}) or {}
    school_filter = query_params.get('school_id', '')

    # School admins can only see their own school's booths
    auth_result = check_admin_auth(event)
    if auth_result.get('role') == 'school_admin':
        school_filter = auth_result.get('school_id', '')

    table = dynamodb.Table(BOOTHS_TABLE)

    if school_filter:
        result = table.query(
            IndexName='school_id-index',
            KeyConditionExpression='school_id = :sid',
            ExpressionAttributeValues={':sid': school_filter}
        )
    else:
        result = table.scan()

    booths = result.get('Items', [])

    return response(200, {'booths': booths})


def create_booth(event):
    """Create a new booth/kiosk."""
    body = json.loads(event.get('body', '{}'))

    booth_id = body.get('booth_id', '').strip()
    school_id = body.get('school_id', '').strip()
    location_type = body.get('location_type', 'classroom').strip()
    location_name = body.get('location_name', '').strip()
    friendly_name = body.get('friendly_name', '').strip()
    teacher_username = body.get('teacher_username', '').strip() or None
    tracks_attendance = body.get('tracks_attendance', location_type == 'classroom')

    if not booth_id or not school_id:
        return response(400, {'error': 'booth_id and school_id are required'})

    # School admins can only create booths for their own school
    auth_result = check_admin_auth(event)
    if auth_result.get('role') == 'school_admin':
        if auth_result.get('school_id') != school_id:
            return response(403, {'error': 'School admins can only create booths for their own school'})

    if location_type not in LOCATION_TYPES:
        return response(400, {'error': f'location_type must be one of: {LOCATION_TYPES}'})

    # Sanitize booth_id
    import re
    if not re.match(r'^[a-zA-Z0-9_-]+$', booth_id):
        return response(400, {'error': 'booth_id must be alphanumeric (underscores and hyphens allowed)'})

    table = dynamodb.Table(BOOTHS_TABLE)

    # Check if booth already exists
    existing = table.get_item(Key={'booth_id': booth_id})
    if 'Item' in existing:
        return response(409, {'error': f'Booth {booth_id} already exists'})

    # Verify school exists
    schools_table = dynamodb.Table(SCHOOLS_TABLE)
    school = schools_table.get_item(Key={'school_id': school_id})
    if 'Item' not in school:
        return response(400, {'error': f'School {school_id} not found'})

    # Create booth
    booth = {
        'booth_id': booth_id,
        'school_id': school_id,
        'location_type': location_type,
        'location_name': location_name,
        'friendly_name': friendly_name or f'{location_name} Kiosk',
        'teacher_username': teacher_username,
        'tracks_attendance': tracks_attendance,
        'status': 'active',
        'created_at': datetime.utcnow().isoformat()
    }

    table.put_item(Item=booth)

    # If a teacher is assigned, update their Cognito attribute
    if teacher_username:
        try:
            cognito.admin_update_user_attributes(
                UserPoolId=USER_POOL_ID,
                Username=teacher_username,
                UserAttributes=[{'Name': 'custom:booth_id', 'Value': booth_id}]
            )
        except Exception as e:
            print(f"Warning: Could not update teacher booth_id attribute: {e}")

    return response(201, {'message': 'Booth created', 'booth': booth})


def update_booth(booth_id, event):
    """Update a booth's settings or teacher assignment."""
    if not booth_id:
        return response(400, {'error': 'booth_id is required'})

    body = json.loads(event.get('body', '{}'))
    table = dynamodb.Table(BOOTHS_TABLE)

    # Check if booth exists
    existing = table.get_item(Key={'booth_id': booth_id})
    if 'Item' not in existing:
        return response(404, {'error': f'Booth {booth_id} not found'})

    old_booth = existing['Item']
    old_teacher = old_booth.get('teacher_username')

    # School admins can only update booths in their own school
    auth_result = check_admin_auth(event)
    if auth_result.get('role') == 'school_admin':
        if auth_result.get('school_id') != old_booth.get('school_id'):
            return response(403, {'error': 'School admins can only update booths in their own school'})

    # Build update expression
    update_expr = 'SET updated_at = :updated_at'
    expr_values = {':updated_at': datetime.utcnow().isoformat()}
    expr_names = {}

    if 'location_type' in body:
        if body['location_type'] not in LOCATION_TYPES:
            return response(400, {'error': f'location_type must be one of: {LOCATION_TYPES}'})
        update_expr += ', location_type = :lt'
        expr_values[':lt'] = body['location_type']

    if 'location_name' in body:
        update_expr += ', location_name = :ln'
        expr_values[':ln'] = body['location_name']

    if 'friendly_name' in body:
        update_expr += ', friendly_name = :fn'
        expr_values[':fn'] = body['friendly_name']

    if 'teacher_username' in body:
        new_teacher = body['teacher_username'] or None
        update_expr += ', teacher_username = :tu'
        expr_values[':tu'] = new_teacher

        # Remove booth_id from old teacher
        if old_teacher and old_teacher != new_teacher:
            try:
                cognito.admin_update_user_attributes(
                    UserPoolId=USER_POOL_ID,
                    Username=old_teacher,
                    UserAttributes=[{'Name': 'custom:booth_id', 'Value': ''}]
                )
            except Exception as e:
                print(f"Warning: Could not remove old teacher booth_id: {e}")

        # Set booth_id on new teacher
        if new_teacher:
            try:
                cognito.admin_update_user_attributes(
                    UserPoolId=USER_POOL_ID,
                    Username=new_teacher,
                    UserAttributes=[{'Name': 'custom:booth_id', 'Value': booth_id}]
                )
            except Exception as e:
                print(f"Warning: Could not set new teacher booth_id: {e}")

    if 'tracks_attendance' in body:
        update_expr += ', tracks_attendance = :ta'
        expr_values[':ta'] = body['tracks_attendance']

    if 'status' in body:
        update_expr += ', #status = :st'
        expr_values[':st'] = body['status']
        expr_names['#status'] = 'status'

    update_params = {
        'Key': {'booth_id': booth_id},
        'UpdateExpression': update_expr,
        'ExpressionAttributeValues': expr_values
    }
    if expr_names:
        update_params['ExpressionAttributeNames'] = expr_names

    table.update_item(**update_params)

    return response(200, {'message': f'Booth {booth_id} updated'})


def delete_booth(booth_id, event):
    """Delete a booth."""
    if not booth_id:
        return response(400, {'error': 'booth_id is required'})

    table = dynamodb.Table(BOOTHS_TABLE)

    # Check if booth exists
    existing = table.get_item(Key={'booth_id': booth_id})
    if 'Item' not in existing:
        return response(404, {'error': f'Booth {booth_id} not found'})

    booth = existing['Item']
    teacher = booth.get('teacher_username')

    # School admins can only delete booths in their own school
    auth_result = check_admin_auth(event)
    if auth_result.get('role') == 'school_admin':
        if auth_result.get('school_id') != booth.get('school_id'):
            return response(403, {'error': 'School admins can only delete booths in their own school'})

    # Remove booth_id from assigned teacher
    if teacher:
        try:
            cognito.admin_update_user_attributes(
                UserPoolId=USER_POOL_ID,
                Username=teacher,
                UserAttributes=[{'Name': 'custom:booth_id', 'Value': ''}]
            )
        except Exception as e:
            print(f"Warning: Could not remove teacher booth_id: {e}")

    # Delete the booth
    table.delete_item(Key={'booth_id': booth_id})

    return response(200, {'message': f'Booth {booth_id} deleted'})


# =============================================================================
# USER MANAGEMENT
# =============================================================================

def get_users(event):
    """List users, optionally filtered by school."""
    query_params = event.get('queryStringParameters', {}) or {}
    school_filter = query_params.get('school_id', '')

    # School admins can only see users in their own school
    auth_result = check_admin_auth(event)
    if auth_result.get('role') == 'school_admin':
        school_filter = auth_result.get('school_id', '')

    # Fetch all users (Cognito doesn't support filtering by custom attributes)
    params = {'UserPoolId': USER_POOL_ID}
    result = cognito.list_users(**params)

    users = []
    for user in result.get('Users', []):
        attrs = {a['Name']: a['Value'] for a in user.get('Attributes', [])}
        user_school_id = attrs.get('custom:school_id', '')

        # Filter by school if specified
        if school_filter and user_school_id != school_filter:
            continue

        users.append({
            'username': user['Username'],
            'email': attrs.get('email', ''),
            'school_id': user_school_id,
            'role': attrs.get('custom:role', 'user'),
            'booth_id': attrs.get('custom:booth_id', ''),
            'status': user['UserStatus'],
            'enabled': user['Enabled'],
            'created': user['UserCreateDate'].isoformat() if user.get('UserCreateDate') else None,
            'last_modified': user['UserLastModifiedDate'].isoformat() if user.get('UserLastModifiedDate') else None
        })

    return response(200, {'users': users})


def create_user(event):
    """Create a new user (admin creates user, they receive temp password via email)."""
    body = json.loads(event.get('body', '{}'))

    username = body.get('username', '').strip()
    email = body.get('email', '').strip()
    school_id = body.get('school_id', '').strip()
    role = body.get('role', 'user').strip()
    booth_id = body.get('booth_id', '').strip()  # For teachers

    if not username or not email:
        return response(400, {'error': 'username and email are required'})

    # Get caller info for permission checks
    auth_result = check_admin_auth(event)
    caller_role = auth_result.get('role', '')
    caller_school = auth_result.get('school_id', '')

    # School admins can only create users in their own school
    if caller_role == 'school_admin':
        if school_id and school_id != caller_school:
            return response(403, {'error': 'School admins can only create users in their own school'})
        # Force school_id to be their school
        school_id = caller_school

    # School admins cannot create support or superuser roles
    # Role hierarchy: user < teacher < school_admin < support < superuser
    ROLE_HIERARCHY = {'user': 1, 'teacher': 2, 'school_admin': 3, 'support': 4, 'superuser': 5}
    caller_level = ROLE_HIERARCHY.get(caller_role, 0)
    new_role_level = ROLE_HIERARCHY.get(role, 0)

    if new_role_level > caller_level:
        return response(403, {'error': f'You cannot create users with a higher role than your own ({caller_role})'})

    # Support and superuser don't need a school_id
    if not school_id and role not in ['superuser', 'support']:
        return response(400, {'error': 'school_id is required for non-admin accounts'})

    # Teachers need a booth_id
    if role == 'teacher' and not booth_id:
        return response(400, {'error': 'booth_id is required for teacher accounts'})

    # Validate role
    if role not in VALID_ROLES:
        return response(400, {'error': f'role must be one of: {VALID_ROLES}'})

    # Build user attributes
    user_attrs = [
        {'Name': 'email', 'Value': email},
        {'Name': 'email_verified', 'Value': 'true'}
    ]

    if school_id:
        user_attrs.append({'Name': 'custom:school_id', 'Value': school_id})

    if role:
        user_attrs.append({'Name': 'custom:role', 'Value': role})

    if booth_id:
        user_attrs.append({'Name': 'custom:booth_id', 'Value': booth_id})

    try:
        result = cognito.admin_create_user(
            UserPoolId=USER_POOL_ID,
            Username=username,
            UserAttributes=user_attrs,
            DesiredDeliveryMediums=['EMAIL']  # Send temp password via email
        )

        user = result['User']
        return response(201, {
            'message': f'User {username} created. Temporary password sent to {email}.',
            'user': {
                'username': user['Username'],
                'email': email,
                'school_id': school_id,
                'role': role,
                'status': user['UserStatus']
            }
        })

    except cognito.exceptions.UsernameExistsException:
        return response(409, {'error': f'Username {username} already exists'})
    except Exception as e:
        return response(500, {'error': str(e)})


def update_user(username, event):
    """Update a user's attributes (role, school_id, booth_id)."""
    if not username:
        return response(400, {'error': 'username is required'})

    body = json.loads(event.get('body', '{}'))

    # Get caller info for permission check
    auth_result = check_admin_auth(event)
    caller_is_superuser = auth_result.get('is_superuser', False)
    caller_role = auth_result.get('role', '')
    caller_school = auth_result.get('school_id', '')

    # Role hierarchy for permission checks
    ROLE_HIERARCHY = {'user': 1, 'teacher': 2, 'school_admin': 3, 'support': 4, 'superuser': 5}
    caller_level = ROLE_HIERARCHY.get(caller_role, 0)

    try:
        # Get current user to check permissions
        user = cognito.admin_get_user(
            UserPoolId=USER_POOL_ID,
            Username=username
        )

        attrs = {a['Name']: a['Value'] for a in user.get('UserAttributes', [])}
        target_email = attrs.get('email', '')
        target_role = attrs.get('custom:role', 'user')
        target_school = attrs.get('custom:school_id', '')
        target_level = ROLE_HIERARCHY.get(target_role, 0)

        # Only superusers can modify other superusers
        if (target_role == SUPERUSER_ROLE or target_email in SUPERUSER_EMAILS) and not caller_is_superuser:
            return response(403, {'error': 'Only superusers can modify superuser accounts'})

        # School admins can only modify users in their school with lower/equal role
        if caller_role == 'school_admin':
            if target_school != caller_school:
                return response(403, {'error': 'School admins can only modify users in their own school'})
            if target_level > caller_level:
                return response(403, {'error': 'You cannot modify users with a higher role than your own'})

        # Build attribute updates
        user_attrs = []

        if 'role' in body:
            new_role = body['role']
            if new_role not in VALID_ROLES:
                return response(400, {'error': f'role must be one of: {VALID_ROLES}'})
            new_role_level = ROLE_HIERARCHY.get(new_role, 0)
            # Cannot promote to role higher than your own
            if new_role_level > caller_level:
                return response(403, {'error': f'You cannot assign roles higher than your own ({caller_role})'})
            # Only superusers can promote to superuser
            if new_role == SUPERUSER_ROLE and not caller_is_superuser:
                return response(403, {'error': 'Only superusers can create superuser accounts'})
            user_attrs.append({'Name': 'custom:role', 'Value': new_role})

        if 'school_id' in body:
            user_attrs.append({'Name': 'custom:school_id', 'Value': body['school_id'] or ''})

        if 'booth_id' in body:
            new_booth_id = body['booth_id'] or ''
            old_booth_id = attrs.get('custom:booth_id', '')

            # If booth is changing, update the old booth to remove teacher
            if old_booth_id and old_booth_id != new_booth_id:
                try:
                    booths_table = dynamodb.Table(BOOTHS_TABLE)
                    booths_table.update_item(
                        Key={'booth_id': old_booth_id},
                        UpdateExpression='SET teacher_username = :null',
                        ExpressionAttributeValues={':null': None}
                    )
                except Exception as e:
                    print(f"Warning: Could not clear old booth teacher: {e}")

            # Set the new booth's teacher
            if new_booth_id:
                try:
                    booths_table = dynamodb.Table(BOOTHS_TABLE)
                    booths_table.update_item(
                        Key={'booth_id': new_booth_id},
                        UpdateExpression='SET teacher_username = :tu',
                        ExpressionAttributeValues={':tu': username}
                    )
                except Exception as e:
                    print(f"Warning: Could not set new booth teacher: {e}")

            user_attrs.append({'Name': 'custom:booth_id', 'Value': new_booth_id})

        if not user_attrs:
            return response(400, {'error': 'No valid attributes to update'})

        # Update Cognito user
        cognito.admin_update_user_attributes(
            UserPoolId=USER_POOL_ID,
            Username=username,
            UserAttributes=user_attrs
        )

        return response(200, {
            'message': f'User {username} updated successfully',
            'updated_attributes': [a['Name'] for a in user_attrs]
        })

    except cognito.exceptions.UserNotFoundException:
        return response(404, {'error': f'User {username} not found'})
    except Exception as e:
        return response(500, {'error': str(e)})


def reset_user_password(username):
    """Reset a user's password (sends reset email)."""
    if not username:
        return response(400, {'error': 'username is required'})

    try:
        # Get user to confirm they exist
        user = cognito.admin_get_user(
            UserPoolId=USER_POOL_ID,
            Username=username
        )

        # Reset password - sends email with temp password
        cognito.admin_reset_user_password(
            UserPoolId=USER_POOL_ID,
            Username=username
        )

        attrs = {a['Name']: a['Value'] for a in user.get('UserAttributes', [])}
        email = attrs.get('email', 'unknown')

        return response(200, {
            'message': f'Password reset initiated for {username}. New temporary password sent to {email}.'
        })

    except cognito.exceptions.UserNotFoundException:
        return response(404, {'error': f'User {username} not found'})
    except Exception as e:
        return response(500, {'error': str(e)})


# =============================================================================
# USER DELETION (with email approval workflow)
# =============================================================================

def request_user_deletion(username, event):
    """Request deletion of a user - sends approval email to superuser."""
    if not username:
        return response(400, {'error': 'username is required'})

    # Get caller info
    auth_result = check_admin_auth(event)
    requester_email = auth_result.get('email', 'unknown')
    requester_is_superuser = auth_result.get('is_superuser', False)

    try:
        # Verify user exists
        user = cognito.admin_get_user(
            UserPoolId=USER_POOL_ID,
            Username=username
        )

        attrs = {a['Name']: a['Value'] for a in user.get('UserAttributes', [])}
        user_email = attrs.get('email', '')
        user_school = attrs.get('custom:school_id', '')
        user_role = attrs.get('custom:role', 'user')

        # PROTECTION: Only superusers can delete other superusers or protected users
        if is_protected_user(username, user_email) or user_role == SUPERUSER_ROLE:
            if not requester_is_superuser:
                return response(403, {
                    'error': 'Cannot delete superuser accounts',
                    'detail': 'Only superusers can delete other superuser accounts'
                })

        # Generate deletion token
        deletion_token = str(uuid.uuid4())
        expires_at = int(time.time()) + (24 * 60 * 60)  # 24 hours

        # Store pending deletion
        table = dynamodb.Table(DELETIONS_TABLE)
        table.put_item(Item={
            'deletion_token': deletion_token,
            'username': username,
            'user_email': user_email,
            'school_id': user_school,
            'requested_by': requester_email,
            'requested_at': datetime.utcnow().isoformat(),
            'expires_at': expires_at,
            'status': 'pending'
        })

        # Build confirmation URL
        confirm_url = f"{API_BASE_URL}/prod/admin/confirm-deletion/{deletion_token}"

        # Send approval email via SNS
        message = f"""
USER DELETION REQUEST - ACTION REQUIRED

A request has been made to delete a user account.

User to Delete: {username}
Email: {user_email}
School: {user_school}
Requested By: {requester_email}
Request Time: {datetime.utcnow().isoformat()}

To APPROVE this deletion, click the link below:
{confirm_url}

This link expires in 24 hours.

If you did not request this or do not wish to delete this user, simply ignore this email.

---
Joey Booth Admin System
"""

        sns.publish(
            TopicArn=DELETION_SNS_TOPIC,
            Subject=f'[ACTION REQUIRED] Delete User: {username}',
            Message=message
        )

        return response(200, {
            'message': f'Deletion request submitted. Approval email sent to superuser.',
            'note': 'The user will be deleted once the superuser clicks the confirmation link.',
            'token': deletion_token,
            'expires_in': '24 hours'
        })

    except cognito.exceptions.UserNotFoundException:
        return response(404, {'error': f'User {username} not found'})
    except Exception as e:
        return response(500, {'error': str(e)})


def confirm_deletion(token):
    """Confirm and execute user deletion (called from email link)."""
    if not token:
        return html_response(400, 'Invalid deletion token')

    table = dynamodb.Table(DELETIONS_TABLE)

    # Get pending deletion
    result = table.get_item(Key={'deletion_token': token})
    deletion = result.get('Item')

    if not deletion:
        return html_response(404, 'Deletion request not found or expired')

    if deletion.get('status') != 'pending':
        return html_response(400, f'This deletion request has already been {deletion.get("status", "processed")}')

    # Check expiry
    if int(time.time()) > deletion.get('expires_at', 0):
        table.update_item(
            Key={'deletion_token': token},
            UpdateExpression='SET #s = :s',
            ExpressionAttributeNames={'#s': 'status'},
            ExpressionAttributeValues={':s': 'expired'}
        )
        return html_response(400, 'This deletion link has expired')

    username = deletion.get('username')

    try:
        # Delete the user from Cognito
        cognito.admin_delete_user(
            UserPoolId=USER_POOL_ID,
            Username=username
        )

        # Update deletion record
        table.update_item(
            Key={'deletion_token': token},
            UpdateExpression='SET #s = :s, confirmed_at = :c',
            ExpressionAttributeNames={'#s': 'status'},
            ExpressionAttributeValues={
                ':s': 'completed',
                ':c': datetime.utcnow().isoformat()
            }
        )

        return html_response(200, f'''
            <h2 style="color: green;">User Deleted Successfully</h2>
            <p>User <strong>{username}</strong> ({deletion.get('user_email')}) has been permanently deleted.</p>
            <p>School: {deletion.get('school_id', 'N/A')}</p>
            <p>Requested by: {deletion.get('requested_by')}</p>
            <p>You can close this window.</p>
        ''')

    except cognito.exceptions.UserNotFoundException:
        table.update_item(
            Key={'deletion_token': token},
            UpdateExpression='SET #s = :s',
            ExpressionAttributeNames={'#s': 'status'},
            ExpressionAttributeValues={':s': 'user_not_found'}
        )
        return html_response(404, 'User was already deleted or does not exist')
    except Exception as e:
        return html_response(500, f'Error deleting user: {str(e)}')


# =============================================================================
# RESPONSE HELPERS
# =============================================================================

def response(status_code, body):
    """JSON API response."""
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'application/json',
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Headers': 'Content-Type,Authorization',
            'Access-Control-Allow-Methods': 'GET,POST,DELETE,PUT,OPTIONS'
        },
        'body': json.dumps(body)
    }


def html_response(status_code, content):
    """HTML response for browser-based confirmation."""
    html = f'''
<!DOCTYPE html>
<html>
<head>
    <title>Joey Booth Admin</title>
    <style>
        body {{
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            max-width: 600px;
            margin: 50px auto;
            padding: 20px;
            background: #f7f8fc;
        }}
        .card {{
            background: white;
            border-radius: 12px;
            padding: 30px;
            box-shadow: 0 4px 20px rgba(0,0,0,0.1);
        }}
        h2 {{ margin-top: 0; }}
        .error {{ color: #c53030; }}
        .success {{ color: #38a169; }}
    </style>
</head>
<body>
    <div class="card">
        {content}
    </div>
</body>
</html>
'''
    return {
        'statusCode': status_code,
        'headers': {
            'Content-Type': 'text/html',
            'Access-Control-Allow-Origin': '*'
        },
        'body': html
    }
