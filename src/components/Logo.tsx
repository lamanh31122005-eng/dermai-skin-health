import { Link } from "@tanstack/react-router";
import { ScanFace } from "lucide-react";

export function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2">
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-primary text-primary-foreground shadow-elegant">
        <ScanFace className="h-5 w-5" />
      </span>
      <span className="font-display text-lg font-bold">
        Derm<span className="text-primary">AI</span>
      </span>
    </Link>
  );
}
