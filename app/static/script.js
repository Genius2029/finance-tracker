import { frame, terrain } from "/static/terrain.js";
import { signIn, submitting } from "/static/session.js";

frame();
terrain();

const form = document.getElementById("loginForm");

submitting(form, async () => {
  const email = document.getElementById("emailInput");
  const password = document.getElementById("passwordInput");
  if (!email.value.trim()) return { text: "Enter your email.", field: email };
  if (!password.value) return { text: "Enter your password.", field: password };
  if (!(await signIn(email.value.trim(), password.value))) {
    return { text: "The email and the password do not match. Check both and try again.", field: password };
  }
  location.href = "/dashboard";
});
