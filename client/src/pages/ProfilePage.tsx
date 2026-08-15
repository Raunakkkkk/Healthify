import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Calendar, LogOut, Mail, User } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { authApi } from "@/api/auth";
import { queryKeys } from "@/features/queryKeys";
import { useAuthStore } from "@/store/authStore";
import { describeError } from "@/lib/errors";

function Detail({ icon: Icon, label, value }: { icon: typeof User; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="rounded-lg bg-muted p-2">
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <div>
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-medium">{value}</p>
      </div>
    </div>
  );
}

/**
 * Read-only.
 *
 * The previous version edited the profile and changed the password through
 * `/user/*` endpoints. Neither is an assignment requirement, and both add
 * account-security surface (re-authentication, email-change verification,
 * session invalidation on password change) that would need doing properly
 * rather than partially. Dropped deliberately — see docs/DECISIONS_FOR_REVIEW.md.
 */
export default function ProfilePage() {
  const navigate = useNavigate();
  const logout = useAuthStore((state) => state.logout);

  const profile = useQuery({
    queryKey: queryKeys.auth.me,
    queryFn: () => authApi.me(),
  });

  const handleSignOut = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight lg:text-3xl">Profile</h1>
        <p className="text-sm text-muted-foreground lg:text-base">Your account details</p>
      </div>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle className="text-base">Account</CardTitle>
          <CardDescription>Signed in to Healthify AI</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {profile.isPending ? (
            <div className="space-y-3">
              {[0, 1, 2].map((key) => (
                <Skeleton key={key} className="h-12" />
              ))}
            </div>
          ) : profile.isError ? (
            <p className="text-sm text-destructive">{describeError(profile.error)}</p>
          ) : (
            <>
              <Detail icon={User} label="Name" value={profile.data.name} />
              <Detail icon={Mail} label="Email" value={profile.data.email} />
              <Detail
                icon={Calendar}
                label="Member since"
                value={format(new Date(profile.data.createdAt), "d MMMM yyyy")}
              />
            </>
          )}

          <Separator />

          <Button variant="outline" onClick={handleSignOut} className="gap-2">
            <LogOut className="h-4 w-4" /> Sign out
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
