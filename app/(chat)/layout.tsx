import { ChatApp } from "@/components/chat-app";

export default function ChatLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <ChatApp />
      {children}
    </>
  );
}
