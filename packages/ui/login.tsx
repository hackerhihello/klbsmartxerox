import { t } from "./locale";
import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { api } from "../../convex/ref";
import { Field, error, tr } from "./common";
export function Account({
  admin = false,
  op = "login",
  token = "",
  done = () => {},
}) {
  const [mode, set] = useState(op),
    [login, L] = useState(""),
    [password, P] = useState(""),
    [name, N] = useState(""),
    [slug, S] = useState(""),
    [role, R] = useState("Staff"),
    [secret, K] = useState(""),
    [busy, B] = useState(false);
  const account = useAction(api.files.account);
  const shop = ["create", "register"].includes(mode);
  return (
    <form
      className={"stack " + (op === "login" ? "panel narrow" : "")}
      onSubmit={async (e) => {
        e.preventDefault();
        B(true);
        try {
          const session = await account({
            login,
            password,
            op: mode,
            token: mode === "admin" ? secret : token,
            info: { name, slug, role },
          });
          if (session) {
            if (admin !== session.admin)
              throw Error("Use the appropriate login portal");
            sessionStorage.setItem(admin ? "admin" : "owner", session.token);
            location.reload();
          } else {
            alert(
              mode === "register"
                ? "Registration received. Await administrator activation."
                : "Account created",
            );
            P("");
            set(op);
            done();
          }
        } catch (e) {
          error(e);
        } finally {
          B(false);
        }
      }}
    >
      <h2>
        {mode === "login"
          ? admin
            ? "Platform administration"
            : tr("Shop sign in", "ಅಂಗಡಿ ಲಾಗಿನ್", "दुकान लॉगिन")
          : shop
            ? "Register shop"
            : mode === "staff"
              ? "Add team member"
              : "Initial administrator"}
      </h2>
      {shop && (
        <>
          <Field label="Shop name" required value={name} onChange={N} />
          <Field
            label="Shop URL slug"
            required
            pattern="[a-z0-9-]{3,48}"
            value={slug}
            onChange={S}
          />
        </>
      )}
      {mode === "admin" && (
        <Field
          type="password"
          label="Bootstrap key"
          value={secret}
          onChange={K}
        />
      )}
      {mode === "staff" && (
        <Field
          label="Role"
          options={["Manager", "Staff"]}
          value={role}
          onChange={R}
        />
      )}
      <Field label="Email or mobile" required value={login} onChange={L} />
      <Field
        label="Password · 10+ characters"
        minLength={10}
        required
        type="password"
        value={password}
        onChange={P}
      />
      <button disabled={busy} className="primary">
        {busy
          ? "Please wait…"
          : mode === "login"
            ? tr("Sign in", "ಲಾಗಿನ್", "लॉग इन")
            : "Create account"}
      </button>
      {op === "login" && (
        <button
          type="button"
          onClick={() =>
            set(mode === "login" ? (admin ? "admin" : "register") : "login")
          }
        >
          {mode !== "login"
            ? "Back to sign in"
            : admin
              ? "First-time setup"
              : "Register a shop"}
        </button>
      )}
    </form>
  );
}
export function Logout({ token }) {
  const logout = useMutation(api.core.logout);
  return (
    <button
      onClick={async () => {
        try {
          await logout({ token });
        } finally {
          sessionStorage.clear();
          location.reload();
        }
      }}
    >
      {t("Sign out")}
    </button>
  );
}
