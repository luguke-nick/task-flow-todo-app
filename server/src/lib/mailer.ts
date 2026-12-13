export interface MailerConfig {
  resendApiKey: string | null;
  emailFrom: string;
}

export interface SendResetEmailResult {
  deliveredViaEmail: boolean;
  previewUrl?: string;
}

export async function sendPasswordResetEmail(
  options: {
    toEmail: string;
    displayName: string;
    resetUrl: string;
  },
  mailerConfig: MailerConfig
): Promise<SendResetEmailResult> {
  const { toEmail, displayName, resetUrl } = options;

  if (mailerConfig.resendApiKey) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mailerConfig.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: mailerConfig.emailFrom,
        to: [toEmail],
        subject: 'Reset your TaskFlow password',
        html: `
          <div style="font-family: Inter, Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #0f172a;">
            <h2 style="margin: 0 0 12px;">Reset your password</h2>
            <p style="margin: 0 0 16px; color: #475569; line-height: 1.5;">
              Hi ${escapeHtml(displayName)}, we received a request to reset the password for your TaskFlow account.
              Click the button below to choose a new password. This link expires in 30 minutes.
            </p>
            <p style="margin: 24px 0;">
              <a href="${escapeHtml(resetUrl)}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 10px;">
                Reset password
              </a>
            </p>
            <p style="margin: 0; font-size: 13px; color: #64748b;">
              If you did not request a password reset, you can safely ignore this email.
            </p>
          </div>
        `,
        text: `Hi ${displayName},\n\nReset your TaskFlow password using the link below (expires in 30 minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(`Email delivery failed (${response.status}): ${errorText}`);
    }

    return { deliveredViaEmail: true };
  }

  if (process.env.NODE_ENV !== 'test') {
    console.info(`[mailer] Password reset link for ${toEmail}: ${resetUrl}`);
  }

  return {
    deliveredViaEmail: false,
    previewUrl: resetUrl,
  };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
