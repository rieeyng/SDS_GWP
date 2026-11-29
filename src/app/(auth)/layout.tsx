export const dynamic = "force-dynamic";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="text-xs font-semibold tracking-wider text-accent uppercase">Samsung SDS</div>
          <h1 className="text-xl font-semibold">AWP Event Planner</h1>
        </div>
        {children}
      </div>
    </main>
  );
}
