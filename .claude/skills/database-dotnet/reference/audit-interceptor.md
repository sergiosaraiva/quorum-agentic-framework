# Audit Interceptor (dotnet pack)

Interceptor (when `*_by` is required): a `SaveChangesInterceptor` walks `ChangeTracker.Entries<IAudited>()`, stamps `Created*` on `Added`, `Updated*` on `Modified`, from `TimeProvider` and the principal.
