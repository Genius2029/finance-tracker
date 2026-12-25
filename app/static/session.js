// Shared by the log in and the register pages.
export async function signIn(email, password) {
  const response = await fetch("/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) return false;
  localStorage.setItem("token", (await response.json()).access_token);
  return true;
}

// Runs the form once at a time and shows what went wrong next to the button.
export function submitting(form, run) {
  const error = form.querySelector(".error");
  const button = form.querySelector("button[type=submit]");
  form.addEventListener("input", (e) => e.target.removeAttribute("aria-invalid"));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    error.textContent = "";
    let problem;
    try {
      problem = await run();
    } catch {
      problem = { text: "The server does not answer. Check your connection and try again." };
    }
    button.disabled = false;
    if (!problem) return;
    error.textContent = problem.text;
    problem.field?.setAttribute("aria-invalid", "true");
    problem.field?.focus();
  });
}
