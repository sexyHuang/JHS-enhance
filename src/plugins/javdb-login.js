import { javDbApi } from '../api/javdb.js';

let loginDialogOpen = false;

function openJavDbLogin(onSignedIn) {
    if (loginDialogOpen) return;
    loginDialogOpen = true;
    let closed = false;

    layer.open({
        type: 1,
        title: "JavDB 登录",
        area: ["min(360px, 95vw)", "auto"],
        shadeClose: false,
        content: `
            <form style="padding: 20px; display: grid; gap: 12px;">
                <input class="input" name="username" placeholder="用户名或邮箱" aria-label="用户名或邮箱"
                    autocomplete="username" required>
                <input class="input" name="password" type="password" placeholder="密码" aria-label="密码"
                    autocomplete="current-password" required>
                <div style="display: flex; gap: 8px; align-items: center; justify-content: space-between;">
                    <img width="130" alt="JavDB 图形验证码" hidden>
                    <button class="button is-small" name="refresh" type="button">换一张验证码</button>
                </div>
                <input class="input" name="captcha" placeholder="图形验证码" aria-label="图形验证码"
                    autocomplete="off" spellcheck="false" required>
                <div role="status" aria-live="polite"></div>
                <button class="button is-info" name="signIn" type="submit" disabled>登录</button>
            </form>
        `,
        success: (layero, index) => {
            const form = layero.find("form")[0];
            const { username, password, captcha, refresh, signIn } = form.elements;
            const image = form.querySelector("img");
            const status = form.querySelector('[role="status"]');
            let challenge;

            async function refreshCaptcha(message = "") {
                challenge = null;
                captcha.value = "";
                image.hidden = true;
                image.removeAttribute("src");
                refresh.disabled = signIn.disabled = true;
                status.textContent = "正在获取验证码…";
                try {
                    const nextChallenge = await javDbApi.fetchLoginCaptcha();
                    if (closed) return;
                    challenge = nextChallenge;
                    image.src = `data:image/gif;base64,${challenge.image}`;
                    image.hidden = false;
                    signIn.disabled = false;
                    status.textContent = message;
                } catch (error) {
                    const reason = error?.message || "获取验证码失败";
                    status.textContent = message ? `${message}。换图失败：${reason}` : reason;
                } finally {
                    refresh.disabled = false;
                }
            }

            refresh.addEventListener("click", () => refreshCaptcha());
            form.addEventListener("submit", async event => {
                event.preventDefault();
                if (!challenge || signIn.disabled) return;
                const account = username.value.trim();
                const answer = captcha.value.trim();
                if (!account || !password.value || !answer) {
                    status.textContent = "请输入用户名、密码和验证码";
                    return;
                }
                if (Date.now() >= challenge.expiresAt) {
                    await refreshCaptcha("验证码已过期，请输入新的验证码");
                    return;
                }

                refresh.disabled = signIn.disabled = true;
                status.textContent = "正在登录…";
                try {
                    const token = await javDbApi.login(account, password.value, challenge, answer);
                    if (closed) return;
                    localStorage.setItem("jhs_appAuthorization", token);
                } catch (error) {
                    if (!closed) await refreshCaptcha(error?.message || "登录失败，请重试");
                    return;
                }
                layer.close(index);
                show.ok("登录成功");
                onSignedIn();
            });
            refreshCaptcha();
        },
        end: () => {
            closed = true;
            loginDialogOpen = false;
        },
    });
}

export { openJavDbLogin };
