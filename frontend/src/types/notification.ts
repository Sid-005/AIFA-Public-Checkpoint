export type NotificationType =
  | "new_recommendation"
  | "target_hit"
  | "stop_loss_hit";

export interface Notification {
  id: string;
  type: NotificationType;
  symbol: string;
  message: string;
  timestamp: Date;
  read: boolean;
}
