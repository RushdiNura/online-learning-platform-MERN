import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { resetPassword } from '../services/authService';
import Input from '../components/ui/Input';
import Button from '../components/ui/Button';

// Target of the link in the password-reset email: /reset-password/:token
const ResetPassword = () => {
  const { token } = useParams();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [linkExpired, setLinkExpired] = useState(false);
  const [loading, setLoading] = useState(false);

  const onSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) return setError('Password must be at least 6 characters.');
    if (password !== confirm) return setError('The two passwords do not match.');

    setLoading(true);
    try {
      await resetPassword(token, password);
      toast.success('Password updated. Signing you in…');
      // The API signs the user in with the new password; a full page load lets the app pick up that session.
      window.location.assign('/dashboard');
    } catch (err) {
      const message = err.response?.data?.message || 'Could not reset your password. Please try again.';
      if (/invalid or expired/i.test(message)) setLinkExpired(true);
      setError(message);
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-[calc(100vh-140px)] max-w-md flex-col justify-center px-4 py-16">
      <h1 className="font-display text-2xl font-semibold text-gray-900">Choose a new password</h1>
      <p className="mt-1 text-sm text-gray-500">Enter a new password for your account.</p>

      <form onSubmit={onSubmit} className="mt-8 space-y-4">
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <Input
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
        />

        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}{' '}
            {linkExpired && (
              <Link to="/forgot-password" className="font-semibold underline">
                Request a new link
              </Link>
            )}
          </p>
        )}

        <Button type="submit" className="w-full" loading={loading}>
          Update password
        </Button>
      </form>
    </div>
  );
};

export default ResetPassword;
