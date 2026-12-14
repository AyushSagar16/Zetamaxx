import { Suspense } from "react";
import { AdminView, AdminWait } from "@/components/views/AdminView";

// No title of its own here, and an empty page while waiting: to anyone but the admin this
// address is the "not found" page, so nothing served before the browser knows who is asking
// may say what it is. The view names the tab once it knows. Who may see it is only known in
// the browser (and checked again by the API), so the view renders inside Suspense like the
// other pages that depend on the session.
export default function AdminPage() {
  return (
    <Suspense fallback={<AdminWait />}>
      <AdminView />
    </Suspense>
  );
}
