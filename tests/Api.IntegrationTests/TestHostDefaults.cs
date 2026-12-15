using System.Runtime.CompilerServices;

namespace Api.IntegrationTests;

/// <summary>
/// A test host never needs configuration reload, and each host that watches its config files holds one Linux inotify
/// instance. The limit (<c>fs.inotify.max_user_instances</c>, 128 by default) is per user, not per process, so a run
/// that shares the machine with other processes can hit it, and <c>WebApplication.CreateBuilder</c> then throws an
/// <see cref="IOException"/> before any option is validated. The host builder reads this key from the environment while it
/// is created, so it is set once, before the first host, for every factory in this assembly.
/// </summary>
internal static class TestHostDefaults
{
    // CA2255 targets libraries; this assembly is a test executable and the setting must exist before any test runs.
#pragma warning disable CA2255
    [ModuleInitializer]
#pragma warning restore CA2255
    internal static void DisableConfigurationReload() =>
        Environment.SetEnvironmentVariable("DOTNET_hostBuilder__reloadConfigOnChange", "false");
}
