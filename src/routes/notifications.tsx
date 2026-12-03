import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { 
  Bell, Trash2, CheckCircle2, Circle, AlertCircle, TrendingUp, Target, Users, LayoutDashboard 
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";

import { useAuth } from "@/lib/auth";
import { 
  subscribeToNotifications, 
  markNotificationAsRead, 
  markAllNotificationsAsRead, 
  deleteNotification, 
  deleteSelectedNotifications, 
  deleteAllNotifications,
  type AppNotification
} from "@/lib/notificationHistory";
import { FullPageLoader } from "@/components/Loader";
import { Button } from "@/components/ui/button";
import { AppShell } from "@/components/AppShell";
import { BackButton } from "@/components/BackButton";

export const Route = createFileRoute("/notifications")({
  component: NotificationsRoute,
});

function getIconForType(type: AppNotification["type"]) {
  switch (type) {
    case "expense": return <TrendingUp className="size-[19px] text-[#ff3b30]" />;
    case "income": return <TrendingUp className="size-[19px] text-primary" />;
    case "family": return <Users className="size-[19px] text-[#0a84ff]" />;
    default: return <Bell className="size-[19px] text-muted-foreground" />;
  }
}

function NotificationsRoute() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isLoadingData, setIsLoadingData] = useState(true);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate({ to: "/login", replace: true });
      return;
    }

    const unsub = subscribeToNotifications(user.uid, (data) => {
      setNotifications(data);
      setIsLoadingData(false);
      
      // Cleanup selected IDs that might have been deleted
      setSelectedIds(prev => {
        const newSet = new Set(prev);
        const existingIds = new Set(data.map(n => n.id));
        for (const id of Array.from(newSet)) {
          if (!existingIds.has(id)) newSet.delete(id);
        }
        return newSet;
      });
    });

    return () => unsub();
  }, [user, loading, navigate]);

  if (loading || isLoadingData) return <FullPageLoader label="Loading notifications..." />;
  if (!user) return null;

  const allSelected = notifications.length > 0 && selectedIds.size === notifications.length;
  const someSelected = selectedIds.size > 0 && !allSelected;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(notifications.map(n => n.id)));
    }
  };

  const toggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds(prev => {
      const newSet = new Set(prev);
      if (newSet.has(id)) newSet.delete(id);
      else newSet.add(id);
      return newSet;
    });
  };

  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    await deleteSelectedNotifications(user.uid, Array.from(selectedIds));
    setSelectedIds(new Set());
    toast.success(`${selectedIds.size} notifications deleted`);
  };

  const handleDeleteAll = async () => {
    if (confirm("Delete all notifications? All notification history will be permanently deleted.")) {
      await deleteAllNotifications(user.uid);
      setSelectedIds(new Set());
      toast.success("All notifications deleted");
    }
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsAsRead(user.uid);
    toast.success("All marked as read");
  };

  const handleNotificationClick = async (n: AppNotification) => {
    if (!n.read) {
      await markNotificationAsRead(user.uid, n.id);
    }
    if (n.route) {
      navigate({ to: n.route });
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl pb-20 md:max-w-[760px] md:pb-28 md:pt-6">
        <div className="slide-down mb-6 flex flex-wrap items-end justify-between gap-x-3 gap-y-4 md:mb-12">
          <div className="flex flex-col items-start gap-4">
            <BackButton fallback="/" className="size-10 bg-secondary hover:bg-secondary/80" />
            <h1 className="font-display text-[32px] font-semibold leading-tight tracking-tight text-foreground md:text-[56px] md:leading-[1.07] md:tracking-[-0.025em]">Notifications</h1>
          </div>
          {notifications.length > 0 && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={handleMarkAllRead} className="group h-9 cursor-pointer rounded-full border-0 bg-secondary px-3.5 text-[13px] font-medium text-foreground shadow-none hover:bg-secondary/80 hover:text-foreground">
                <CheckCircle2 className="mr-0.5 size-4 text-primary" /> Mark all read
              </Button>
              <Button variant="outline" size="sm" onClick={handleDeleteAll} className="group h-9 cursor-pointer rounded-full border-0 bg-secondary px-3.5 text-[13px] font-medium text-destructive shadow-none hover:bg-destructive/10 hover:text-destructive">
                <Trash2 className="mr-0.5 size-4" /> Delete all
              </Button>
            </div>
          )}
        </div>

        {notifications.length > 0 && (
          <div className="fade-in group-list mb-3 flex min-h-[52px] items-center justify-between py-1.5 pl-2 pr-2 md:mb-5 md:rounded-full md:pl-3 md:pr-3">
            <div
              className="group flex min-h-11 cursor-pointer select-none items-center gap-3 rounded-xl px-2.5 shadow-none transition-[background-color] duration-150 hover:bg-muted/70"
              onClick={toggleSelectAll}
            >
              <div className={`grid size-[22px] place-items-center rounded-full transition-[background-color,box-shadow] duration-200 ${
                allSelected ? "bg-primary" :
                someSelected ? "bg-primary" : "shadow-[inset_0_0_0_1.5px_var(--input)] group-hover:shadow-[inset_0_0_0_1.5px_var(--primary)]"
              }`}>
                {allSelected && <CheckCircle2 className="pop-in size-3.5 text-primary-foreground" />}
                {someSelected && <div className="pop-in h-0.5 w-2.5 rounded-full bg-primary-foreground" />}
              </div>
              <span className="num text-[15px] text-foreground">
                {selectedIds.size > 0 ? `${selectedIds.size} selected` : "Select all"}
              </span>
            </div>

            {selectedIds.size > 0 && (
              <Button variant="destructive" size="sm" onClick={handleDeleteSelected} className="pop-in h-9 rounded-full bg-destructive px-4 text-[14px] font-medium text-white shadow-none transition-[scale] duration-200 hover:bg-destructive/90 hover:shadow-none active:scale-[0.97]">
                Delete Selected
              </Button>
            )}
          </div>
        )}

        {notifications.length === 0 ? (
          <div className="stagger flex flex-col items-center justify-center px-6 py-20 text-center">
            <div className="relative mb-5 grid size-16 place-items-center rounded-full bg-secondary text-muted-foreground">
              <Bell className="size-7" />
            </div>
            <h2 className="font-display text-[20px] font-semibold tracking-tight text-foreground">No notifications yet</h2>
            <p className="mt-1.5 max-w-[270px] text-[15px] leading-relaxed text-muted-foreground">
              Your notifications will appear here. We'll let you know when something important happens!
            </p>
          </div>
        ) : (
          <div className="stagger group-list flex flex-col md:rounded-[28px] md:shadow-[4px_12px_40px_6px_rgb(0_0_0/0.06)]">
            {notifications.map(n => (
              <NotificationCard
                key={n.id}
                notification={n}
                isSelected={selectedIds.has(n.id)}
                onToggleSelect={(e) => toggleSelect(n.id, e)}
                onClick={() => handleNotificationClick(n)}
                onDelete={() => deleteNotification(user.uid, n.id)}
              />
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

function NotificationCard({ 
  notification, 
  isSelected, 
  onToggleSelect, 
  onClick,
  onDelete
}: { 
  notification: AppNotification;
  isSelected: boolean;
  onToggleSelect: (e: React.MouseEvent) => void;
  onClick: () => void;
  onDelete: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [startX, setStartX] = useState<number | null>(null);
  const [currentX, setCurrentX] = useState(0);

  // Swipe logic
  const handleTouchStart = (e: React.TouchEvent) => {
    setStartX(e.touches[0].clientX);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startX === null) return;
    const diff = e.touches[0].clientX - startX;
    // Only allow swipe right
    if (diff > 0 && diff < 100) {
      setCurrentX(diff);
    }
  };

  const handleTouchEnd = () => {
    if (currentX > 60) {
      onDelete();
    }
    setStartX(null);
    setCurrentX(0);
  };

  return (
    <div className="group relative overflow-hidden bg-destructive shadow-none" onClick={onClick}>
      {/* Background Delete Action Layer (revealed on swipe) */}
      <div className="absolute inset-y-0 left-0 flex w-24 items-center justify-start pl-6 text-white">
        <Trash2 className="size-6" />
      </div>

      {/* Foreground Card */}
      <div
        ref={cardRef}
        className={`relative flex cursor-pointer items-start gap-3 bg-card px-4 py-3 md:gap-4 md:px-6 md:py-5 md:after:left-[116px] transition-[transform,background-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] after:pointer-events-none after:absolute after:bottom-0 after:left-[100px] after:right-0 after:h-px after:bg-border hover:bg-[color-mix(in_oklab,var(--card)_96%,var(--foreground))] active:bg-secondary [:last-child>&]:after:hidden`}
        style={{ transform: `translateX(${currentX}px)` }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="-m-3 grid select-none place-items-center self-center rounded-full p-3 transition-[scale] duration-200 active:scale-90"
          onClick={onToggleSelect}
        >
          {isSelected ? (
            <CheckCircle2 className="pop-in size-5 fill-primary text-primary-foreground" />
          ) : (
            <Circle className="size-5 text-muted-foreground/40 transition-colors duration-200 hover:text-primary" />
          )}
        </div>

        <div
          className={`grid size-10 shrink-0 place-items-center rounded-[11px] ${
            notification.type === "expense"
              ? "bg-[#ff3b30]/10"
              : notification.type === "income"
              ? "bg-primary/10"
              : notification.type === "family"
              ? "bg-[#0a84ff]/10"
              : "bg-secondary"
          }`}
        >
          {getIconForType(notification.type)}
        </div>

        <div className="min-w-0 flex-1 pt-0.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden
                className={`size-2.5 shrink-0 rounded-full bg-primary ${!notification.read ? "" : "hidden"}`}
              />
              <h3 className={`truncate text-[15.5px] tracking-[-0.012em] ${!notification.read ? 'font-semibold text-foreground' : 'font-normal text-foreground'}`}>
                {notification.title}
              </h3>
            </div>
            <span className="num shrink-0 whitespace-nowrap text-[12px] text-muted-foreground">
              {formatDistanceToNow(new Date(notification.createdAt), { addSuffix: true })}
            </span>
          </div>
          <p className={`mt-0.5 line-clamp-2 text-[14px] leading-snug ${!notification.read ? 'text-foreground/80' : 'text-muted-foreground'}`}>
            {notification.body}
          </p>
        </div>

        <button
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          className="ml-1 hidden size-9 shrink-0 place-items-center self-center rounded-full text-muted-foreground transition-[color,background-color,scale] duration-200 hover:bg-destructive/10 hover:text-destructive active:scale-90 sm:grid"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
    </div>
  );
}
