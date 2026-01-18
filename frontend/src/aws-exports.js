// AWS Amplify Configuration
// Replace these values with your own after running `terraform apply`
const awsConfig = {
    Auth: {
        region: "us-east-1",
        userPoolId: "us-east-1_XXXXXXXXX",  // From terraform output: cognito_user_pool_id
        userPoolWebClientId: "xxxxxxxxxxxxxxxxxxxxxxxxxx",  // From terraform output: cognito_client_id
    },
    API: {
        endpoints: [
            {
                name: "JoeyAPI",
                endpoint: "https://xxxxxxxxxx.execute-api.us-east-1.amazonaws.com/prod",  // From terraform output: api_endpoint
                region: "us-east-1"
            }
        ]
    }
};

export default awsConfig;