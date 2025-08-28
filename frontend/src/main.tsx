import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Amplify } from 'aws-amplify';
import './index.css'
import App from './App.tsx'

// Configure Amplify
// Replace these placeholder values with the actual outputs from your CDK deployment
Amplify.configure({
  Auth: {
    Cognito: {
      userPoolId: 'REPLACE_WITH_YOUR_USER_POOL_ID',
      userPoolClientId: 'REPLACE_WITH_YOUR_USER_POOL_CLIENT_ID',
    }
  }
});


createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
