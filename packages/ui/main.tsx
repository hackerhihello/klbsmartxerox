import { t } from "./locale";
import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { ConvexReactClient, ConvexProvider } from "convex/react";
import { Moon, Sun, Languages, ShieldCheck } from "lucide-react";
import { params, lang, backend, desktop, Field } from "./common";
import Customer from "../../apps/customer-web";
import Owner from "../../apps/owner-dashboard";
import Admin from "../../apps/super-admin";
import "./style.css";
const mode = import.meta.env.MODE;
const app =
  desktop || mode === "owner"
    ? "owner"
    : mode === "admin"
      ? "admin"
      : params.get("app") || "customer";
const client = new ConvexReactClient(
  backend || "https://offline-demo.convex.cloud",
);
class Boundary extends React.Component<any, any> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="panel">
        <h2>Unable to load this page</h2>
        <p>Check the shop URL, connection or session.</p>
        <button
          onClick={() => {
            sessionStorage.clear();
            location.reload();
          }}
        >
          Reload
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
function Setup() {
  const [url, set] = useState(""),
    [web, w] = useState("");
  return (
    <section className="panel narrow">
      <h2>Connect this device</h2>
      <p>
        Use the dedicated KLB deployment. Only enter URLs supplied by your
        administrator.
      </p>
      <Field label="Convex deployment URL" value={url} onChange={set} />
      <Field label="Customer website URL" value={web} onChange={w} />
      <button
        className="primary"
        onClick={() => {
          if (
            !/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)?\.convex\.cloud$/.test(
              url,
            ) ||
            !/^https:\/\//.test(web)
          )
            return alert("Enter valid HTTPS addresses");
          localStorage.setItem("klbBackend", url);
          localStorage.setItem("klbCustomer", web);
          location.reload();
        }}
      >
        Connect
      </button>
    </section>
  );
}
function Root() {
  const [dark, set] = useState(localStorage.theme === "dark");
  const info = params.get("info");
  return (
    <div className={dark ? "dark" : ""}>
      <header>
        <nav>
          <a className="brand" href={location.pathname + location.search}>
            <img src="./mark.svg" width="42" />
            KLB <span>Smart Xerox</span>
          </a>
          <div className="row">
            <Languages />
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => {
                localStorage.language = e.target.value;
                location.reload();
              }}
            >
              <option value="en">English</option>
              <option value="kn">ಕನ್ನಡ</option>
              <option value="hi">हिन्दी</option>
            </select>
            <button
              aria-label="Theme"
              onClick={() => {
                localStorage.theme = dark ? "light" : "dark";
                set(!dark);
              }}
            >
              {dark ? <Sun /> : <Moon />}
            </button>
          </div>
        </nav>
      </header>
      <main>
        <Boundary>
          {info ? (
            <section className="panel narrow">
              <h1>
                {info === "privacy"
                  ? "Document privacy"
                  : "Delete your account"}
              </h1>
              {info === "privacy" ? (
                <p>
                  Only prepared sheets are submitted. Your shop team and
                  assigned print station use them to fulfil the order. Files are
                  stored privately in Convex. Access ends on completion,
                  cancellation, rejection, deletion request or after 24 hours.
                  Failed deletions are retried. Daily cleanup removes orders,
                  payments and related records older than 7 days. Keep your
                  tracking link private. A deletion request cannot recall a
                  sheet already sent to a printer.
                </p>
              ) : (
                <p>
                  Guests can delete documents from their tracking link. Shop
                  owners can request account deletion in Settings. Staff should
                  contact their shop owner. The administrator must review
                  business records and process the request.
                </p>
              )}
              <button onClick={() => history.back()}>Back</button>
            </section>
          ) : app === "customer" ? (
            <Customer />
          ) : !backend ? (
            <Setup />
          ) : app === "admin" ? (
            <Admin />
          ) : (
            <Owner />
          )}
        </Boundary>
      </main>
      <footer>
        <ShieldCheck /> KLB Smart Xerox{" "}
        <a href="?info=privacy">{t("Privacy")}</a>
        <a href="?info=delete">Account deletion</a>
        {app === "customer" && <a href="?app=owner">{t("Shop login")}</a>}
      </footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <ConvexProvider client={client}>
    <Root />
  </ConvexProvider>,
);
