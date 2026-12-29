"use client";
import { Moon, Sun } from "lucide-react";
export function ThemeButton() {
  return <button className="btn btn-quiet btn-icon" aria-label="Switch between light and dark" onClick={() => { const d = document.documentElement, t = d.dataset.theme === "light" ? "dark" : "light"; d.dataset.theme = t; try { localStorage.setItem("theme", t); } catch { /* blocked */ } }}><Sun className="hidden size-4 dark:block" /><Moon className="size-4 dark:hidden" /></button>;
}
