"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Field, Modal, SelectInput } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import type { User } from "@/lib/types";
import { useState } from "react";

/**
 * Makes a new store PIN and shows it once. The server picks it (so nobody chooses 1234 or a birthday) and keeps only a
 * digest. Store staff only: portal users sign in with email and password.
 */
export function PinDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const qc = useQueryClient();
  const [length, setLength] = useState<"4" | "6">(user.pinLength === 6 ? "6" : "4");
  const make = useMutation({
    mutationFn: () => api.post<{ pin: string }>(`/users/${user.id}/pin`, { length: Number(length) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
  return (
    <Modal
      open
      onClose={onClose}
      title={`Store PIN for ${user.name}`}
      footer={
        make.data ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={make.isPending} onClick={() => make.mutate()}>
              {user.pinSetAt ? "Make new PIN" : "Make PIN"}
            </Button>
          </>
        )
      }
    >
      {make.data ? (
        <div className="space-y-3 text-center">
          <div className="font-mono text-4xl font-semibold tracking-[0.3em]">{make.data.pin}</div>
          <p className="text-sm text-muted-foreground">
            Tell {user.name} this PIN in person. It is shown only now. They type it on a store phone to open an app.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {make.isError && <Alert tone="danger">{errorMessage(make.error)}</Alert>}
          {user.pinSetAt && <Alert tone="warning">Their current PIN stops working, and any store app they have open is closed.</Alert>}
          <Field label="Length" hint="4 digits is usual; 6 if they want a longer one.">
            <SelectInput
              value={length}
              onValueChange={(v) => setLength(v as "4" | "6")}
              options={[
                { value: "4", label: "4 digits" },
                { value: "6", label: "6 digits" },
              ]}
            />
          </Field>
        </div>
      )}
    </Modal>
  );
}
