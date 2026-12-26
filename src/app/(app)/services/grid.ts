import type { Slot } from "@/lib/services/roster";
import type { GridSlot } from "@/components/week-grid";

export const forGrid = (slots: Slot[]): GridSlot[] => slots.map((s) => ({
  id: s.id, service_id: s.service_id, service: s.service, on_date: s.on_date, start_time: s.start_time, member_id: s.member_id, member: s.member,
  pinned: s.pinned, over: s.ends_at.getTime() <= Date.now(), offered: s.cover_id,
}));
