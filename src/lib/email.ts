import nodemailer from "nodemailer";

export type SendEmailResult = {
  success: boolean;
  isConfigured: boolean;
  error?: string;
};

/**
 * SMTP 트랜스포터 생성
 */
function getTransporter() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // 465 포트는 SSL/TLS, 587은 STARTTLS
    auth: {
      user,
      pass,
    },
  });
}

/**
 * 비밀번호 재설정 6자리 보안 인증번호 이메일 발송
 */
export async function sendPasswordResetEmail(
  toEmail: string,
  name: string,
  otpCode: string
): Promise<SendEmailResult> {
  const transporter = getTransporter();

  // 1. SMTP가 환경변수에 설정되어 있는 경우 실제 메일 발송
  if (transporter) {
    try {
      const from = process.env.SMTP_FROM || `"덕산약품 BI 시스템" <${process.env.SMTP_USER}>`;
      
      const htmlContent = `
        <div style="font-family: 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; max-width: 540px; margin: 0 auto; padding: 32px 24px; border: 1px solid #e2e8f0; border-radius: 16px; background-color: #ffffff; color: #1e293b;">
          <div style="margin-bottom: 24px;">
            <h2 style="color: #7c4dff; margin: 0; font-size: 22px; font-weight: 800;">덕산약품 DuksanBI</h2>
            <p style="color: #64748b; margin-top: 4px; font-size: 13px;">비즈니스 인텔리전스 및 ERP 통합 포털</p>
          </div>
          
          <h3 style="font-size: 18px; margin: 0 0 16px 0; color: #0f172a;">비밀번호 재설정 보안 인증번호</h3>
          
          <p style="font-size: 14px; line-height: 1.6; color: #334155; margin: 0 0 24px 0;">
            안녕하세요, <strong>${name}</strong>님.<br/>
            회원님의 계정 비밀번호 재설정을 위한 6자리 보안 인증번호입니다.<br/>
            웹사이트의 인증번호 입력란에 아래 번호를 정확히 입력해주세요.
          </p>
          
          <div style="background-color: #f5f3ff; border: 1px solid #ddd6fe; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px;">
            <span style="font-size: 12px; font-weight: 600; color: #7c4dff; display: block; margin-bottom: 8px;">인증번호 (유효시간: 10분)</span>
            <div style="font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #6d28d9; font-family: monospace;">
              ${otpCode}
            </div>
          </div>
          
          <p style="font-size: 12px; line-height: 1.5; color: #94a3b8; margin: 0;">
            * 본인이 비밀번호 재설정을 요청하지 않은 경우, 즉시 시스템 관리자에게 문의하시기 바랍니다.<br/>
            * 인증번호는 발송 시점으로부터 10분간만 유효합니다.
          </p>
          
          <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 28px 0 16px 0;" />
          <p style="font-size: 11px; color: #94a3b8; margin: 0; text-align: center;">
            본 메일은 발신 전용 메일이며 회신되지 않습니다. © 덕산약품공업 DuksanBI. All rights reserved.
          </p>
        </div>
      `;

      await transporter.sendMail({
        from,
        to: toEmail,
        subject: `[덕산약품 DuksanBI] 비밀번호 재설정 인증번호 [${otpCode}]`,
        text: `[덕산약품 DuksanBI] 비밀번호 재설정 인증번호는 [${otpCode}] 입니다. 10분 이내에 입력해주세요.`,
        html: htmlContent,
      });

      console.log(`[EMAIL DISPATCH] Real email successfully sent to: ${toEmail}`);
      return { success: true, isConfigured: true };
    } catch (err: unknown) {
      console.error("[EMAIL DISPATCH ERROR] Failed to send email via SMTP:", err);
      return {
        success: false,
        isConfigured: true,
        error: "이메일 발송 서버 통신 중 오류가 발생했습니다.",
      };
    }
  }

  // 2. SMTP가 아직 설정되지 않은 경우: 서버 콘솔에 로그 출력 (로컬 개발용)
  console.log("==========================================================");
  console.log(`[EMAIL SIMULATION] SMTP 미설정 상태 - 개발 모드 인증코드 안내`);
  console.log(`수신자: ${toEmail} (${name})`);
  console.log(`보안 인증번호: [ ${otpCode} ] (유효시간 10분)`);
  console.log(`실제 메일을 발송하려면 .env에 SMTP_HOST, SMTP_USER, SMTP_PASS를 설정하세요.`);
  console.log("==========================================================");

  return { success: true, isConfigured: false };
}
