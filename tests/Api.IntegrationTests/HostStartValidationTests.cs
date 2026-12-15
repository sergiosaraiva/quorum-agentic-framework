using Microsoft.Extensions.Options;

namespace Api.IntegrationTests;

/// <summary>
/// This test has failed now and then with no <c>OptionsValidationException</c> in the chain. The exception was never captured,
/// so the cause of those failures is inferred. The same symptom was reproduced under stress as an <see cref="IOException"/>
/// from <c>WebApplication.CreateBuilder</c>: the Linux inotify instance limit (per user, 128 by default) was reached. Every
/// host watched its config files, and a host that fails while the Orders endpoints are mapped never reaches
/// <c>app.Run()</c>, so it is never disposed and kept its instance. <see cref="TestHostDefaults"/> turns config reload off
/// for every test host, so a host holds no inotify instance. Running this class alone is a precaution against another host
/// taking this one's startup exception; it was not shown to be needed. A new failure prints the exception the host threw.
/// </summary>
[CollectionDefinition("host-start", DisableParallelization = true)]
public sealed class HostStartCollection;

[Collection("host-start")]
public class HostStartValidationTests
{
    // An invalid value stops the host before it serves anything: ValidateOnStart, or for Orders keys the options read in MapOrdersEndpoints.
    [Theory]
    [InlineData("RateLimiting:PermitLimit", "0")]
    [InlineData("RateLimiting:WindowSeconds", "0")]
    [InlineData("Database:CommandTimeoutSeconds", "0")]
    [InlineData("Orders:MaxPageNumber", "0")]
    [InlineData("Orders:MaxCreateRequestBytes", "2047")]
    [InlineData("Orders:MaxCreateRequestBytes", "1048577")]
    [InlineData("RateLimiting:ConcurrentRequestsPerUser", "0")]
    [InlineData("Database:RetryAfterSeconds", "0")]
    [InlineData("Database:MaxPoolSize", "0")]
    [InlineData("Database:MaxPoolSize", "1001")]
    [InlineData("Database:ConnectionWaitTimeoutSeconds", "0")]
    [InlineData("Database:ConnectionWaitTimeoutSeconds", "301")]
    public void Host_InvalidOptionValue_FailsAtStart(string key, string value)
    {
        using var invalid = new InvalidOptionsApiFactory(key, value);

        var ex = Assert.ThrowsAny<Exception>(() => invalid.CreateClient());

        var validation = Chain(ex).OfType<OptionsValidationException>().FirstOrDefault();
        if (validation is null)
        {
            // Name the exception the host really threw (type, message, stack, inner exceptions), not just "none matched".
            Assert.Fail($"No OptionsValidationException for {key}={value}; the host threw:{Environment.NewLine}{ex}");
        }

        Assert.Contains(key[(key.IndexOf(':') + 1)..], validation.Message, StringComparison.Ordinal);
    }

    /// <summary>Walks inner exceptions and flattens aggregates, so the validation failure is found wherever the host wrapped it.</summary>
    private static IEnumerable<Exception> Chain(Exception? ex)
    {
        if (ex is null)
        {
            yield break;
        }

        yield return ex;
        var inner = ex is AggregateException aggregate ? aggregate.InnerExceptions : ex.InnerException is { } one ? [one] : [];
        foreach (var child in inner)
        {
            foreach (var e in Chain(child))
            {
                yield return e;
            }
        }
    }
}
