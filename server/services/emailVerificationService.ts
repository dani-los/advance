import crypto from 'crypto';

interface VerificationCode {
  code: string;
  email: string;
  expires: Date;
  attempts: number;
  createdAt: Date;
}

class EmailVerificationService {
  private static codes = new Map<string, VerificationCode>();
  private static readonly MAX_ATTEMPTS = 3;
  private static readonly CODE_EXPIRY_MINUTES = 15;
  private static readonly CODE_LENGTH = 6;

  /**
   * Generate a 6-digit verification code
   */
  private static generateCode(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  /**
   * Send verification code to email
   */
  static async sendVerificationCode(email: string): Promise<{ success: boolean; message: string }> {
    try {
      // Validate email format
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return { success: false, message: 'Invalid email format' };
      }

      // Check if there's an existing code that's still valid
      const existingCode = this.codes.get(email);
      if (existingCode && existingCode.expires > new Date()) {
        // If code was sent recently (within 1 minute), don't send again
        const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
        if (existingCode.createdAt > oneMinuteAgo) {
          return { 
            success: false, 
            message: 'Verification code already sent. Please wait 1 minute before requesting another.' 
          };
        }
      }

      // Generate new code
      const code = this.generateCode();
      const expires = new Date(Date.now() + this.CODE_EXPIRY_MINUTES * 60 * 1000);

      // Store the code
      this.codes.set(email, {
        code,
        email,
        expires,
        attempts: 0,
        createdAt: new Date()
      });

      // Send email (mock implementation)
      await this.sendEmail(email, code);

      return { success: true, message: 'Verification code sent successfully' };
    } catch (error) {
      console.error('Error sending verification code:', error);
      return { success: false, message: 'Failed to send verification code' };
    }
  }

  /**
   * Verify the submitted code
   */
  static verifyCode(email: string, submittedCode: string): { success: boolean; message: string } {
    const storedCode = this.codes.get(email);

    if (!storedCode) {
      return { success: false, message: 'No verification code found. Please request a new one.' };
    }

    // Check if code has expired
    if (storedCode.expires < new Date()) {
      this.codes.delete(email);
      return { success: false, message: 'Verification code has expired. Please request a new one.' };
    }

    // Check attempts limit
    if (storedCode.attempts >= this.MAX_ATTEMPTS) {
      this.codes.delete(email);
      return { success: false, message: 'Too many failed attempts. Please request a new verification code.' };
    }

    // Increment attempts
    storedCode.attempts++;

    // Verify code
    if (storedCode.code !== submittedCode.trim()) {
      return { 
        success: false, 
        message: `Invalid verification code. ${this.MAX_ATTEMPTS - storedCode.attempts} attempts remaining.` 
      };
    }

    // Code is valid - remove it and return success
    this.codes.delete(email);
    return { success: true, message: 'Email verified successfully' };
  }

  /**
   * Mock email sending (replace with real email service)
   */
  private static async sendEmail(email: string, code: string): Promise<void> {
    // In production, replace this with actual email service (SendGrid, AWS SES, etc.)
    console.log(`
=== EMAIL VERIFICATION ===
To: ${email}
Subject: Verify Your Email Address - AALRAIG System

Dear User,

Please use the following verification code to verify your email address:

Verification Code: ${code}

This code will expire in ${this.CODE_EXPIRY_MINUTES} minutes.

If you did not request this verification, please ignore this email.

Best regards,
AALRAIG IT Administration Team
=========================
    `);

    // Simulate email sending delay
    await new Promise(resolve => setTimeout(resolve, 1000));
  }

  /**
   * Clean up expired codes (call periodically)
   */
  static cleanupExpiredCodes(): void {
    const now = new Date();
    for (const [email, code] of this.codes.entries()) {
      if (code.expires < now) {
        this.codes.delete(email);
      }
    }
  }

  /**
   * Get verification status for an email
   */
  static getVerificationStatus(email: string): { 
    hasCode: boolean; 
    expires?: Date; 
    attempts?: number; 
    maxAttempts: number 
  } {
    const code = this.codes.get(email);
    if (!code) {
      return { hasCode: false, maxAttempts: this.MAX_ATTEMPTS };
    }

    return {
      hasCode: true,
      expires: code.expires,
      attempts: code.attempts,
      maxAttempts: this.MAX_ATTEMPTS
    };
  }
}

// Clean up expired codes every 5 minutes
setInterval(() => {
  EmailVerificationService.cleanupExpiredCodes();
}, 5 * 60 * 1000);

export default EmailVerificationService;
