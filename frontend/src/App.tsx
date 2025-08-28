import { WithAuthenticatorProps, withAuthenticator } from '@aws-amplify/ui-react';
import '@aws-amplify/ui-react/styles.css';
import './App.css';
import { Chat } from './Chat';

// The App component now receives props from withAuthenticator
function App({ signOut, user }: WithAuthenticatorProps) {
  return (
    <>
      <div className="app-container">
        <header className="app-header">
          <h1>Welcome, {user?.username}</h1>
          <button className="signout-button" onClick={signOut}>
            Sign Out
          </button>
        </header>

        <main className="app-main">
          <Chat />
        </main>

      </div>
    </>
  );
}

// Wrap the App component with the withAuthenticator HOC
export default withAuthenticator(App);
