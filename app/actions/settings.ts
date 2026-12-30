"use server";
import { revalidatePath } from "next/cache";
import { updateTimezone } from "@/lib/server/services/settings-service";

export async function updateTimezoneAction(input: unknown) {
  const result = updateTimezone(input);
  if (result.ok) {
    revalidatePath("/settings");
    revalidatePath("/");
  }
  return result;
}
