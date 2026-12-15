// SMS / WhatsApp / email / push behind one interface. All stubs log to the console for now.
export type Channel = "sms" | "whatsapp" | "email" | "push" | "inapp";

export interface MessagingProvider {
  send(channel: Exclude<Channel, "inapp">, to: string, text: string): Promise<void>;
}

class ConsoleMessagingProvider implements MessagingProvider {
  async send(channel: Exclude<Channel, "inapp">, to: string, text: string) {
    console.log(`[${channel}] -> ${to}: ${text}`);
  }
}

export const messaging: MessagingProvider = new ConsoleMessagingProvider();
