// lib/sendEmail.js
const nodemailer = require('nodemailer');

// Create reusable transporter
let transporter = null;

const getTransporter = () => {
    if (transporter) return transporter;

    // Use environment variables for SMTP configuration
    if (process.env.SMTP_HOST) {
        transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: parseInt(process.env.SMTP_PORT) || 587,
            secure: process.env.SMTP_SECURE === 'true',
            auth: {
                user: process.env.SMTP_USER,
                pass: process.env.SMTP_PASS
            }
        });
    } else {
        // Fallback: Use Ethereal for testing (fake SMTP)
        // Emails are captured at https://ethereal.email
        console.log('[EMAIL] No SMTP config found. Using console logging only.');
        return null;
    }

    return transporter;
};

/**
 * Send an email
 * @param {string} to - Recipient email address
 * @param {string} subject - Email subject
 * @param {string} body - Email body (text or HTML)
 * @param {object} options - Additional options (html, attachments, etc.)
 * @returns {Promise<object>} - Send result info
 */
const sendEmail = async (to, subject, body, options = {}) => {
    const transport = getTransporter();

    const mailOptions = {
        from: process.env.EMAIL_FROM || 'noreply@hackathon-judge.local',
        to,
        subject,
        text: body,
        ...options
    };

    // If HTML is provided separately, use it; otherwise treat body as HTML if it contains tags
    if (!mailOptions.html && body.includes('<')) {
        mailOptions.html = body;
    }

    // Development mode: log to console
    if (!transport || process.env.NODE_ENV === 'development') {
        console.log('----------------------------------------');
        console.log('[EMAIL] Development Mode - Email Content:');
        console.log(`[EMAIL] To: ${to}`);
        console.log(`[EMAIL] From: ${mailOptions.from}`);
        console.log(`[EMAIL] Subject: ${subject}`);
        console.log(`[EMAIL] Body: ${body}`);
        console.log('----------------------------------------');
        
        // If no transport, just return mock response
        if (!transport) {
            return { messageId: 'dev-mode-' + Date.now(), accepted: [to] };
        }
    }

    // Send actual email
    try {
        const info = await transport.sendMail(mailOptions);
        console.log(`[EMAIL] Sent to ${to}, messageId: ${info.messageId}`);
        return info;
    } catch (error) {
        console.error(`[EMAIL] Failed to send to ${to}:`, error.message);
        throw error;
    }
};

/**
 * Send invite email with formatted template
 */
const sendInviteEmail = async (to, inviteToken, role) => {
    const appUrl = process.env.APP_URL || 'http://localhost:3000';
    const inviteLink = `${appUrl}/invite/accept?token=${inviteToken}`;

    const subject = 'You have been invited to Hackathon Judge';
    const html = `
        <h2>You're Invited!</h2>
        <p>You have been invited to join Hackathon Judge as a <strong>${role}</strong>.</p>
        <p>Click the link below to accept your invitation and create your account:</p>
        <p><a href="${inviteLink}" style="background-color: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Accept Invitation</a></p>
        <p>Or copy this link: ${inviteLink}</p>
        <p>This invitation expires in 7 days.</p>
        <hr>
        <p style="color: #666; font-size: 12px;">If you did not expect this invitation, you can ignore this email.</p>
    `;

    return sendEmail(to, subject, html, { html });
};

/**
 * Send password reset email with formatted template
 */
const sendPasswordResetEmail = async (to, resetToken) => {
    const appUrl = process.env.APP_URL || 'http://localhost:3000';
    const resetLink = `${appUrl}/reset-password?token=${resetToken}`;

    const subject = 'Reset Your Password - Hackathon Judge';
    const html = `
        <h2>Password Reset Request</h2>
        <p>You requested to reset your password for Hackathon Judge.</p>
        <p>Click the link below to reset your password:</p>
        <p><a href="${resetLink}" style="background-color: #2196F3; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Reset Password</a></p>
        <p>Or copy this link: ${resetLink}</p>
        <p>This link expires in 1 hour.</p>
        <hr>
        <p style="color: #666; font-size: 12px;">If you did not request this reset, you can ignore this email. Your password will remain unchanged.</p>
    `;

    return sendEmail(to, subject, html, { html });
};

module.exports = sendEmail;
module.exports.sendInviteEmail = sendInviteEmail;
module.exports.sendPasswordResetEmail = sendPasswordResetEmail;
