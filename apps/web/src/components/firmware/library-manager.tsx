"use client";

import {useEffect, useState} from "react";
import {digest} from "@/lib/build-artifact";
import type {Header} from "@/lib/cpp-build";

const version = "1.0.0";
const catalog = [
  {name:"FluxBlink.h", hint:"fluxBlink(27, 500) pulses an LED once.", hash:"7d82153dde5e3e787b6f4f574244d97371d978787fda8085fdd36a4527a9b8bd"},
  {name:"FluxTimer.h", hint:"FluxTimer timer; use timer.ready(1000) for a one-second interval.", hash:"7f150bca2e57d1e71b13be455ca77a6ac8a4f836a5f75e8115a81b4281c3fbc3"},
  {name:"FluxButton.h", hint:"FluxButton button(26); call button.begin() then button.pressed(). Use an external pull-down.", hash:"ff7436ab44ee4fd5a4230c5902c350a7835e5d05518933ec853e5a340cbff4d7"},
];

async function checked(name: string, content: string) {
  const hash = await digest(new TextEncoder().encode(content));
  return catalog.some(item => item.name === name && item.hash === hash);
}

export function LibraryManager({account, headers, update, include, busy}: {
  account: string; headers: Header[]; update: (headers: Header[]) => void;
  include: (name: string) => void; busy: boolean;
}) {
  const key = "flux-libs:" + version + ":" + account;
  const [message, status] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    async function restore() {
      const saved: Header[] = JSON.parse(localStorage.getItem(key) ?? "[]");
      const valid: Header[] = [];
      for (const {name} of catalog) {
        const content = saved.find(h => h.name === name)?.content;
        if (content && await checked(name, content)) valid.push({name, content});
      }
      if (active && valid.length) update(valid);
    }
    restore().catch(() => status("Could not restore libraries. Reinstall to continue."))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [key, update]);

  async function toggle(name: string, url: string, installed: boolean) {
    setLoading(true);
    try {
      const next = headers.filter(h => h.name !== name);
      if (!installed) {
        const response = await fetch(url);
        const content = await response.text();
        if (!response.ok || !await checked(name, content)) throw Error();
        next.push({name, content});
      }
      update(next);
      status(installed ? name + " removed." : name + " installed. Choose Include to add it to the sketch.");
      try { localStorage.setItem(key, JSON.stringify(next)); }
      catch { status("Storage unavailable. Changes last until you leave this page."); }
    } catch { status("Download or checksum failed. Retry when online."); }
    finally { setLoading(false); }
  }

  return <details className="border-b border-border px-3 py-2 text-xs">
    <summary className="cursor-pointer font-medium">FLUX Library Manager · {headers.length} installed</summary>
    <p className="my-2 text-secondary">Browser C++ libraries saved for this account on this browser. Removing a library leaves your code intact.</p>
    {catalog.map(({name, hint}) => {
      const installed = headers.some(h => h.name === name);
      const url = "/cpp-v1/libraries/" + version + "/" + name;
      return <div key={name} className="flex flex-wrap items-center gap-3 border-t border-border py-2">
        <div className="min-w-48 flex-1"><strong>{name}</strong> · {version}<p className="text-secondary">{hint}</p></div>
        <a download={name} href={url} className="underline">Download</a>
        {installed && <button type="button" className="text-brand" disabled={busy || loading} onClick={() => include(name)}>Include</button>}
        <button type="button" disabled={busy || loading} className="rounded border border-border px-3 py-1"
          onClick={() => void toggle(name, url, installed)}>{installed ? "Remove" : "Install"}</button>
      </div>;
    })}
    <p role="status">{message}</p>
  </details>;
}
