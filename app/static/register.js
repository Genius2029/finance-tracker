import { frame, terrain } from "/static/terrain.js";
import { signIn, submitting } from "/static/session.js";

frame();
terrain();

const form = document.getElementById("registerForm");

submitting(form, async () => {
  const name = document.getElementById("fullNameInput");
  const email = document.getElementById("emailInput");
  const password = document.getElementById("passwordInput");
  if (!name.value.trim()) return { text: "Enter your name.", field: name };
  if (!email.value.trim() || !email.validity.valid) return { text: "Enter an email like name@example.com.", field: email };
  if (!password.value) return { text: "Choose a password.", field: password };

  const response = await fetch("/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: email.value.trim(), full_name: name.value.trim(), password: password.value }),
  });
  if (response.status === 409) return { text: "This email already has an account. Log in instead.", field: email };
  if (!response.ok) return { text: "The account was not created. Check the fields and try again.", field: name };
  location.href = (await signIn(email.value.trim(), password.value)) ? "/dashboard" : "/login";
});
