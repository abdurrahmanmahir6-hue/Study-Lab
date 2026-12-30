"use server";
import { revalidatePath } from "next/cache";
import { createLearnerTopic } from "@/lib/server/services/topic-create-service";

export async function createLearnerTopicAction(input: unknown) {
  const result = createLearnerTopic(input);
  if (result.ok) {
    revalidatePath("/roadmap", "layout");
    revalidatePath("/cycles/new");
    revalidatePath("/");
  }
  return result;
}
