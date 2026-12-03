import { initTRPC, TRPCError } from "@trpc/server";
import type { Context, ContextUser } from "./context";

const t = initTRPC.context<Context>().create();

export const router = t.router;
export const publicProcedure = t.procedure;
export const middleware = t.middleware;

// Auth middleware — ensures user is logged in
const isAuthenticated = middleware(async ({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Not authenticated" });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user as ContextUser,
    },
  });
});

const blockSuspendedWrites = middleware(async ({ ctx, type, next }) => {
  if (
    ctx.user &&
    ctx.user.role !== "admin" &&
    ctx.user.accountStatus === "suspended" &&
    type === "mutation"
  ) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Your account is suspended. You can view your data but cannot make changes.",
    });
  }
  return next();
});

export const protectedProcedure = t.procedure.use(isAuthenticated).use(blockSuspendedWrites);

// Pro middleware — ensures user has pro role
const isPro = middleware(async ({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Not authenticated" });
  }
  if (ctx.user.role !== "pro") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Pro account required" });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user as ContextUser,
    },
  });
});

export const proProcedure = t.procedure.use(isAuthenticated).use(isPro).use(blockSuspendedWrites);

// Admin middleware — ensures user has admin role (platform operators only)
const isAdmin = middleware(async ({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Not authenticated" });
  }
  if (ctx.user.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Admin account required" });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user as ContextUser,
    },
  });
});

export const adminProcedure = t.procedure.use(isAuthenticated).use(isAdmin);
