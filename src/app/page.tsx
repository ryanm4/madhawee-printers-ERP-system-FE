import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getDefaultRoute } from "@/lib/permissions";

/** Sends the user to the first screen their role opens (the middleware handles signed-out users). */
export default async function HomePage() {
    const token = (await cookies()).get("auth_token")?.value;
    let permissions: string[] = [];
    try {
        const payload = JSON.parse(atob(token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
        if (Array.isArray(payload.permissions)) permissions = payload.permissions;
    } catch {
        // no token or not a JWT: the middleware has already sent them to /login
    }
    redirect(getDefaultRoute(permissions));
}
