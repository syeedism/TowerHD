import { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, LockKeyhole, Mail, Moon, ShieldCheck, Sun, Trash2, User } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ThemeMode } from '../lib/theme';
import type { ClientUser } from '../types';
import { formatUsd } from './CryptoIcon';
import { PlayerAvatar } from './PlayerAvatar';
import { PWAInstallCard } from './PWAInstallPrompt';

interface ProfileViewProps {
  user: ClientUser | null;
  theme?: ThemeMode;
  onThemeChange?: (next: ThemeMode) => void;
  onUserUpdate: (u: ClientUser) => void;
  onRequireAuth: () => void;
}

const ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const KYC_ACCEPTED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

function readKycDocument(file: File): Promise<string> {
  if (!KYC_ACCEPTED_TYPES.has(file.type)) {
    throw new Error('KYC documents must be PNG, JPEG, or WebP images.');
  }
  if (file.size > 2.5 * 1024 * 1024) {
    throw new Error('Each KYC image must be no larger than 2.5 MB.');
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected KYC image.'));
    reader.readAsDataURL(file);
  });
}

async function compressAvatarFile(file: File): Promise<string> {
  if (!ACCEPTED_TYPES.has(file.type)) {
    throw new Error('Please choose a PNG, JPEG, or WebP image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Selected image must be under 5 MB.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Invalid or corrupted image file.'));
    image.src = dataUrl;
  });

  const targetSize = 160;
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas image processing is unavailable in this browser.');
  }

  const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const sx = Math.max(0, Math.floor(((img.naturalWidth || img.width) - side) / 2));
  const sy = Math.max(0, Math.floor(((img.naturalHeight || img.height) - side) / 2));

  ctx.clearRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

  const output = canvas.toDataURL('image/jpeg', 0.85);
  if (output.length > 175_000) {
    return canvas.toDataURL('image/jpeg', 0.68);
  }
  return output;
}

export function ProfileView({
  user,
  theme = 'dark',
  onThemeChange,
  onUserUpdate,
  onRequireAuth,
}: ProfileViewProps) {
  const [username, setUsername] = useState(user?.username || '');
  const [avatarPreview, setAvatarPreview] = useState<string | undefined>(user?.avatarUrl);
  const [avatarTouched, setAvatarTouched] = useState(false);
  const [processingImage, setProcessingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailPrefMsg, setEmailPrefMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [kycFullName, setKycFullName] = useState(user?.kyc.fullName || '');
  const [kycCountry, setKycCountry] = useState(user?.kyc.country || '');
  const [kycDateOfBirth, setKycDateOfBirth] = useState(user?.kyc.dateOfBirth || '');
  const [kycDocumentType, setKycDocumentType] = useState<'passport' | 'national_id' | 'drivers_license'>('passport');
  const [kycDocumentNumber, setKycDocumentNumber] = useState('');
  const [kycFrontFile, setKycFrontFile] = useState<File | null>(null);
  const [kycBackFile, setKycBackFile] = useState<File | null>(null);
  const [kycAttested, setKycAttested] = useState(false);
  const [kycSaving, setKycSaving] = useState(false);
  const [kycMessage, setKycMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (user) {
      setUsername(user.username);
      setAvatarPreview(user.avatarUrl);
      setAvatarTouched(false);
      setKycFullName(user.kyc.fullName || '');
      setKycCountry(user.kyc.country || '');
      setKycDateOfBirth(user.kyc.dateOfBirth || '');
      setKycDocumentType(user.kyc.documentType || 'passport');
    }
  }, [user?.id, user?.username, user?.avatarUrl, user?.kyc.fullName, user?.kyc.country, user?.kyc.dateOfBirth, user?.kyc.documentType]);

  const appearanceCard = (
    <div className="bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-stone-900 dark:text-white">
            Display Theme
          </h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
            Switch between Warm Parchment and Obsidian Ember across the platform.
          </p>
        </div>
        <span className="text-[11px] font-mono font-semibold uppercase px-2.5 py-1 rounded-md bg-stone-100 dark:bg-[#111113] border border-stone-200 dark:border-amber-500/[0.14] text-stone-700 dark:text-stone-300">
          Active: {theme === 'light' ? 'Warm Parchment' : 'Obsidian Ember'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => onThemeChange?.('light')}
          className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
            theme === 'light'
              ? 'bg-amber-500/12 border-amber-500 text-stone-900 shadow-xs'
              : 'bg-stone-50 dark:bg-[#111113] border-stone-200 dark:border-amber-500/[0.14] text-stone-700 dark:text-stone-300 hover:border-stone-300 dark:hover:border-amber-500/30'
          }`}
        >
          <div className="w-9 h-9 rounded-lg bg-amber-400/15 border border-amber-400/40 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <Sun className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-900 dark:text-white">Warm Parchment</div>
            <div className="text-[11px] text-stone-600 dark:text-stone-400">
              Crisp daylight cards with warm amber trim
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onThemeChange?.('dark')}
          className={`flex items-center gap-3 p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
            theme === 'dark'
              ? 'bg-amber-500/15 border-amber-400 text-white shadow-xs'
              : 'bg-stone-50 dark:bg-[#111113] border-stone-200 dark:border-amber-500/[0.14] text-stone-700 dark:text-stone-300 hover:border-stone-300 dark:hover:border-amber-500/30'
          }`}
        >
          <div className="w-9 h-9 rounded-lg bg-orange-500/20 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
            <Moon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold text-stone-900 dark:text-white">Obsidian Ember</div>
            <div className="text-[11px] text-stone-600 dark:text-stone-400">
              Matte charcoal surfaces with crimson &amp; gold accents
            </div>
          </div>
        </button>
      </div>
    </div>
  );

  if (!user) {
    return (
      <div className="space-y-6 max-w-3xl">
        <div className="bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-8 text-center space-y-3">
          <User className="w-8 h-8 text-amber-500 dark:text-amber-400 mx-auto" />
          <h2 className="text-lg font-bold text-stone-900 dark:text-white">Player Profile</h2>
          <p className="text-xs text-stone-600 dark:text-stone-400 max-w-md mx-auto">
            Sign in to customize your public username and upload a profile avatar across player chat and live games.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs cursor-pointer"
          >
            Sign In
          </button>
        </div>

        {onThemeChange && appearanceCard}
        <PWAInstallCard />
      </div>
    );
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setSuccessMsg('');
    setProcessingImage(true);
    try {
      const processed = await compressAvatarFile(file);
      setAvatarPreview(processed);
      setAvatarTouched(true);

      const res = await apiRequest<{ user: ClientUser }>('/api/profile', {
        method: 'POST',
        body: JSON.stringify({ avatarUrl: processed }),
      });
      onUserUpdate(res.user);
      setAvatarPreview(res.user.avatarUrl);
      setAvatarTouched(false);
      setSuccessMsg('Avatar uploaded and updated across your profile.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload avatar.');
    } finally {
      setProcessingImage(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setError('');
    setSuccessMsg('');
    setSaving(true);
    try {
      const res = await apiRequest<{ user: ClientUser }>('/api/profile', {
        method: 'POST',
        body: JSON.stringify({ avatarUrl: null }),
      });
      onUserUpdate(res.user);
      setAvatarPreview(undefined);
      setAvatarTouched(false);
      setSuccessMsg('Avatar removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove avatar.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanName = username.trim();
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(cleanName)) {
      setError('Username must be 3–20 alphanumeric or underscore characters.');
      return;
    }

    setSaving(true);
    try {
      const payload: { username: string; avatarUrl?: string | null } = {
        username: cleanName,
      };
      if (avatarTouched) {
        payload.avatarUrl = avatarPreview || null;
      }

      const res = await apiRequest<{ user: ClientUser }>('/api/profile', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      onUserUpdate(res.user);
      setUsername(res.user.username);
      setAvatarPreview(res.user.avatarUrl);
      setAvatarTouched(false);
      setSuccessMsg('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEmailPromos = async (nextEnabled: boolean) => {
    setEmailPrefMsg(null);
    setEmailSaving(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        emailPromosEnabled: boolean;
        user: ClientUser;
      }>('/api/profile/email-preferences', {
        method: 'POST',
        body: JSON.stringify({ emailPromosEnabled: nextEnabled }),
      });
      onUserUpdate(res.user);
      setEmailPrefMsg({
        ok: true,
        text: res.emailPromosEnabled
          ? 'Promotional & bonus email alerts enabled.'
          : 'Promotional emails paused. Deposit & withdrawal receipts remain active.',
      });
    } catch (err) {
      setEmailPrefMsg({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to update email preferences.',
      });
    } finally {
      setEmailSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);
    if (newPassword !== confirmPassword) {
      setPasswordMessage({ ok: false, text: 'New passwords do not match.' });
      return;
    }
    setPasswordSaving(true);
    try {
      await apiRequest('/api/auth/password/change', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage({ ok: true, text: 'Password changed successfully.' });
    } catch (err) {
      setPasswordMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to change password.',
      });
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleSubmitKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    setKycMessage(null);
    setKycSaving(true);
    try {
      if (!kycFrontFile) {
        throw new Error('Choose the front-side image of your identity document.');
      }
      if (kycDocumentType !== 'passport' && !kycBackFile) {
        throw new Error('Choose the back-side image of your identity document.');
      }
      const frontDocumentDataUrl = await readKycDocument(kycFrontFile);
      const backDocumentDataUrl = kycBackFile ? await readKycDocument(kycBackFile) : undefined;
      const res = await apiRequest<{ user: ClientUser }>('/api/kyc/submit', {
        method: 'POST',
        body: JSON.stringify({
          fullName: kycFullName,
          country: kycCountry,
          dateOfBirth: kycDateOfBirth,
          documentType: kycDocumentType,
          documentNumber: kycDocumentNumber,
          frontDocumentDataUrl,
          backDocumentDataUrl,
          attestationConfirmed: kycAttested,
        }),
      });
      onUserUpdate(res.user);
      setKycFrontFile(null);
      setKycBackFile(null);
      setKycDocumentNumber('');
      setKycAttested(false);
      setKycMessage({ ok: true, text: 'Documents submitted securely. Your KYC is now awaiting admin review.' });
    } catch (err) {
      setKycMessage({
        ok: false,
        text: err instanceof Error ? err.message : 'Unable to submit KYC documents.',
      });
    } finally {
      setKycSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl animate-fade-up">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">Player Profile</h1>
        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
          Set your public display username, switch light/dark mode, and install the Android mobile app.
        </p>
      </div>

      {/* Avatar & Identity Card */}
      <div className="bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center gap-5">
          <PlayerAvatar
            username={username || user.username}
            avatarUrl={avatarPreview}
            size="xl"
            isAdmin={user.isAdmin}
          />

          <div className="flex-1 min-w-[220px] space-y-2.5">
            <div>
              <div className="text-sm font-semibold text-stone-900 dark:text-white">
                {user.username}
              </div>
              <div className="text-xs text-stone-600 dark:text-stone-400">{user.email}</div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={processingImage || saving}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                <Camera className="w-3.5 h-3.5" />
                {processingImage ? 'Processing...' : avatarPreview ? 'Change Avatar' : 'Upload Avatar'}
              </button>

              {avatarPreview && (
                <button
                  type="button"
                  disabled={processingImage || saving}
                  onClick={() => void handleRemoveAvatar()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#221F25] dark:hover:bg-red-500/15 border border-stone-300 dark:border-amber-500/[0.14] text-xs text-stone-700 dark:text-stone-300 hover:text-red-600 dark:hover:text-red-400 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Remove
                </button>
              )}
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              PNG, JPEG, or WebP up to 5 MB. Automatically center-cropped to a square profile image.
            </p>
          </div>
        </div>

        <form
          onSubmit={(e) => void handleSaveProfile(e)}
          className="pt-5 border-t border-stone-200 dark:border-amber-500/[0.12] space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-username"
                className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5"
              >
                Public Username
              </label>
              <input
                id="profile-username"
                type="text"
                required
                minLength={3}
                maxLength={20}
                pattern="[a-zA-Z0-9_]{3,20}"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="your_username"
                className="w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3.5 py-2.5 text-sm font-mono text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
              />
              <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-1">
                3–20 characters: letters, numbers, and underscores only.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300 mb-1.5">
                Account Sign-In Method
              </label>
              <div className="bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-amber-500/[0.14] rounded-lg px-3.5 py-2.5 text-sm text-stone-700 dark:text-stone-300 flex items-center justify-between">
                <span className="capitalize">
                  {user.authMethod === 'google' ? 'Google Sign-In' : 'Email & Password'}
                </span>
                <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                  {user.twoFactorEnabled ? '2FA Enabled' : 'Active'}
                </span>
              </div>
            </div>
          </div>

          {error && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-500/10 border border-red-500/30 rounded-lg px-3.5 py-2.5">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-lg px-3.5 py-2.5 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end">
            <button
              type="submit"
              disabled={saving || processingImage}
              className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 hover:brightness-105 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Username'}
            </button>
          </div>
        </form>
      </div>

      {/* Password Change */}
      <div className="bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
            <LockKeyhole className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-stone-900 dark:text-white">Password</h2>
            <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
              {user.authMethod === 'google'
                ? 'Your Google account manages your password.'
                : 'Confirm your current password before choosing a new one.'}
            </p>
          </div>
        </div>
        {user.authMethod === 'local' && (
          <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="password"
                required
                autoComplete="current-password"
                minLength={8}
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                aria-label="Current password"
                className="w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
              />
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password"
                aria-label="New password"
                className="w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
              />
              <input
                type="password"
                required
                autoComplete="new-password"
                minLength={8}
                maxLength={128}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                aria-label="Confirm new password"
                className="w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
              />
            </div>
            {passwordMessage && (
              <div className={`text-xs rounded-lg px-3 py-2 border ${passwordMessage.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'}`}>
                {passwordMessage.text}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={passwordSaving}
                className="px-4 py-2 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                {passwordSaving ? 'Updating...' : 'Change Password'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* KYC Submission */}
      <div id="identity-verification" className="scroll-mt-24 bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-stone-900 dark:text-white">Identity Verification (KYC)</h2>
              <p className="text-xs text-stone-600 dark:text-stone-400 mt-0.5">
                Identity documents are encrypted and available only to admins reviewing your submission.
              </p>
            </div>
          </div>
          <span className={`text-[11px] font-semibold uppercase px-2.5 py-1 rounded-md border ${
            user.kyc.status === 'verified'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
              : user.kyc.status === 'pending'
                ? 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                : user.kyc.status === 'rejected'
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                  : 'bg-stone-100 dark:bg-[#111113] border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300'
          }`}>
            {user.kyc.status}
          </span>
        </div>

        {user.kyc.status === 'pending' && (
          <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-lg px-3 py-2">
            Your documents are awaiting manual admin review.
          </p>
        )}
        {user.kyc.status === 'verified' && (
          <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
            Your identity has been verified.
          </p>
        )}
        {user.kyc.status === 'rejected' && user.kyc.rejectionReason && (
          <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-500/10 border border-rose-500/25 rounded-lg px-3 py-2">
            Review note: {user.kyc.rejectionReason}
          </p>
        )}
        {(user.kyc.status === 'unverified' || user.kyc.status === 'rejected') && (
          <form onSubmit={(e) => void handleSubmitKyc(e)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Full legal name
                <input
                  required
                  maxLength={100}
                  value={kycFullName}
                  onChange={(e) => setKycFullName(e.target.value)}
                  className="mt-1 w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Country of residence
                <input
                  required
                  maxLength={64}
                  value={kycCountry}
                  onChange={(e) => setKycCountry(e.target.value)}
                  className="mt-1 w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Date of birth
                <input
                  required
                  type="date"
                  value={kycDateOfBirth}
                  onChange={(e) => setKycDateOfBirth(e.target.value)}
                  className="mt-1 w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Document type
                <select
                  value={kycDocumentType}
                  onChange={(e) => setKycDocumentType(e.target.value as typeof kycDocumentType)}
                  className="mt-1 w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                >
                  <option value="passport">Passport</option>
                  <option value="national_id">National ID</option>
                  <option value="drivers_license">Driver license</option>
                </select>
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300 sm:col-span-2">
                Document number
                <input
                  required
                  maxLength={20}
                  value={kycDocumentNumber}
                  onChange={(e) => setKycDocumentNumber(e.target.value)}
                  autoComplete="off"
                  className="mt-1 w-full bg-stone-50 dark:bg-[#111113] border border-stone-300 dark:border-amber-500/[0.14] rounded-lg px-3 py-2.5 text-sm text-stone-900 dark:text-white focus:outline-none focus:border-amber-400"
                />
              </label>
              <label className="text-xs text-stone-700 dark:text-stone-300">
                Front image (PNG, JPEG, WebP; max 2.5 MB)
                <input
                  required
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setKycFrontFile(e.target.files?.[0] || null)}
                  className="mt-1 block w-full text-xs text-stone-600 dark:text-stone-400 file:mr-2 file:px-3 file:py-2 file:rounded-md file:border file:border-stone-300 dark:file:border-stone-700 file:bg-stone-100 dark:file:bg-[#111113] file:text-stone-800 dark:file:text-stone-200"
                />
                {kycFrontFile && <span className="block mt-1 truncate">{kycFrontFile.name}</span>}
              </label>
              {kycDocumentType !== 'passport' && (
                <label className="text-xs text-stone-700 dark:text-stone-300">
                  Back image (required; max 2.5 MB)
                  <input
                    required
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => setKycBackFile(e.target.files?.[0] || null)}
                    className="mt-1 block w-full text-xs text-stone-600 dark:text-stone-400 file:mr-2 file:px-3 file:py-2 file:rounded-md file:border file:border-stone-300 dark:file:border-stone-700 file:bg-stone-100 dark:file:bg-[#111113] file:text-stone-800 dark:file:text-stone-200"
                  />
                  {kycBackFile && <span className="block mt-1 truncate">{kycBackFile.name}</span>}
                </label>
              )}
            </div>
            <label className="flex items-start gap-2 text-xs text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={kycAttested}
                onChange={(e) => setKycAttested(e.target.checked)}
                className="mt-0.5 accent-amber-500"
              />
              I confirm these details and identity documents belong to me and are accurate.
            </label>
            {kycMessage && (
              <div className={`text-xs rounded-lg px-3 py-2 border ${kycMessage.ok ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'}`}>
                {kycMessage.text}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={kycSaving}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-yellow-400 via-amber-400 to-orange-500 text-stone-950 font-bold text-xs cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {kycSaving ? 'Uploading securely...' : 'Submit for Review'}
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Email Notifications & Promotions */}
      <div className="bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Email Alerts &amp; Promotions
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Automatic email notifications sent to <span className="font-mono text-slate-800 dark:text-slate-200">{user.email}</span>.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono font-semibold uppercase px-2.5 py-1 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300">
            Wallet Receipts: Always On
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-amber-500/[0.14] space-y-1">
            <div className="font-semibold text-stone-900 dark:text-white">
              Deposit &amp; Withdrawal Receipts
            </div>
            <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
              Instant confirmation emails whenever you request a deposit or withdrawal, and as soon as it is approved or updated.
            </p>
          </div>

          <label className="p-3.5 rounded-xl bg-stone-50 dark:bg-[#111113] border border-stone-200 dark:border-amber-500/[0.14] flex items-start justify-between gap-3 cursor-pointer hover:border-amber-500/40 transition-colors">
            <div className="space-y-1">
              <div className="font-semibold text-stone-900 dark:text-white">
                Promotions, Cash Codes &amp; Races
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-relaxed">
                Receive bonus offers, new promo banners, and limited-claim cash code drops by email.
              </p>
            </div>
            <input
              type="checkbox"
              disabled={emailSaving}
              checked={user.emailPromosEnabled !== false}
              onChange={(e) => void handleToggleEmailPromos(e.target.checked)}
              className="mt-1 h-4 w-4 accent-amber-500 cursor-pointer shrink-0"
            />
          </label>
        </div>

        {emailPrefMsg && (
          <div
            className={`text-xs rounded-lg px-3.5 py-2 border ${
              emailPrefMsg.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
            }`}
          >
            {emailPrefMsg.text}
          </div>
        )}
      </div>

      {/* Theme Switcher */}
      {onThemeChange && appearanceCard}

      {/* Android & Mobile App Install */}
      <PWAInstallCard />

      {/* Account Snapshot */}
      <div id="account-statistics" className="scroll-mt-24 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-4">
          <div className="text-xs text-stone-600 dark:text-stone-400">Main USDT Balance</div>
          <div className="text-lg font-mono tabular-nums font-bold text-amber-600 dark:text-amber-400 mt-1">
            {formatUsd(user.totalBalanceUsd)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-4">
          <div className="text-xs text-stone-600 dark:text-stone-400">Total Wagered</div>
          <div className="text-lg font-mono tabular-nums font-bold text-orange-600 dark:text-orange-400 mt-1">
            {formatUsd(user.wagerCompletedUsd || 0)}
          </div>
        </div>
        <div className="bg-white dark:bg-[#18171A] border border-stone-200 dark:border-amber-500/[0.14] rounded-xl p-4">
          <div className="text-xs text-stone-600 dark:text-stone-400">Member Since</div>
          <div className="text-lg font-mono tabular-nums font-bold text-stone-800 dark:text-stone-200 mt-1">
            {new Date(user.createdAt).toLocaleDateString()}
          </div>
        </div>
      </div>
    </div>
  );
}
