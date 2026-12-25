"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { Alert, Button, Spinner } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/providers/auth";

interface ConsentRequest {
  app: string;
  redirectTo: string;
  canApprove: boolean;
}

/** Allow or deny an app. Either way the browser goes back to the app, which finishes connecting by itself. */
export function ConsentForm() {
  const params = useSearchParams();
  const request = params.get("request");
  const problem = params.get("error");
  const { data: me } = useMe();
  const info = useQuery({
    queryKey: ["oauth-request", request],
    queryFn: () => api.get<ConsentRequest>("/oauth/requests", { request: request! }),
    enabled: !!request && !problem,
    retry: false,
  });
  const decide = useMutation({
    mutationFn: (allow: boolean) => api.post<{ redirectTo: string }>(`/oauth/requests/${allow ? "approve" : "deny"}`, { request }),
    onSuccess: ({ redirectTo }) => {
      window.location.href = redirectTo;
    },
  });

  if (problem || !request) {
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-lg font-semibold">Could not connect the app</h1>
        <p className="text-sm text-muted-foreground">{problem ?? "This link is incomplete. Start again from the app."}</p>
      </div>
    );
  }
  if (info.isLoading) return <Spinner rows={3} label="Checking the app…" />;
  if (info.error) {
    return (
      <div className="space-y-3 text-center">
        <h1 className="text-lg font-semibold">Could not connect the app</h1>
        <p className="text-sm text-muted-foreground">{errorMessage(info.error)}</p>
      </div>
    );
  }
  const { app, redirectTo, canApprove } = info.data!;

  // Once approved the browser is on its way back to the app.
  if (decide.isSuccess) {
    return <p className="text-center text-sm text-muted-foreground">Returning you to {app}… You can close this tab if nothing happens.</p>;
  }

  return (
    <div className="space-y-5">
      <div className="space-y-1.5 text-center">
        <h1 className="text-lg font-semibold tracking-tight">Connect {app}?</h1>
        <p className="text-sm text-muted-foreground">{me ? <>Signed in as {me.name}</> : null}</p>
      </div>

      {canApprove ? (
        <>
          <div className="space-y-2 rounded-xl border border-border p-4 text-sm leading-relaxed">
            <p>
              <span className="font-medium">{app}</span> will be able to <span className="font-medium">see and change everything</span> in
              GJ-CRM that you can, as you: orders, vendors and the vendor book, customers, sales, staff, settings and users.
            </p>
            <p className="text-muted-foreground">
              Every change is recorded in the audit log under your name. You can disconnect it any time from Settings → Connected apps.
            </p>
          </div>
          <p className="text-center text-xs text-muted-foreground">You will be sent back to {redirectTo}.</p>
          {decide.isError && <Alert tone="danger">{errorMessage(decide.error)}</Alert>}
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" disabled={decide.isPending} onClick={() => decide.mutate(false)}>
              Deny
            </Button>
            <Button loading={decide.isPending && decide.variables} disabled={decide.isPending} onClick={() => decide.mutate(true)}>
              Allow
            </Button>
          </div>
        </>
      ) : (
        <>
          <Alert tone="warning">Only a superadmin can connect apps to GJ-CRM. Ask the owner to connect it.</Alert>
          <Button variant="secondary" className="w-full" loading={decide.isPending} onClick={() => decide.mutate(false)}>
            Go back to {app}
          </Button>
        </>
      )}
    </div>
  );
}
