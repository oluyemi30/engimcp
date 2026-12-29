"use client";

import dynamic from "next/dynamic";

/** The designer reads the last design from this browser, so it starts there and not on the server. */
export const PartDeskHere = dynamic(() => import("./part-desk").then((m) => m.PartDesk), { ssr: false, loading: () => <p role="status">Opening the designer.</p> });
