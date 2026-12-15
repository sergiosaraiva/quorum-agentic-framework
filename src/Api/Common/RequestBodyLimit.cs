using Microsoft.AspNetCore.Http.Metadata;

namespace Api.Common;

/// <summary>
/// Answers a 413 problem response when the declared <c>Content-Length</c> exceeds the endpoint's
/// <see cref="IRequestSizeLimitMetadata"/> limit (TQ-029), before the body is bound. A body with no declared length is
/// stopped by the server while it is read, which applies the same metadata. Register it after routing, authentication,
/// authorization and the rate limiter, so 401, 403 and 429 come first.
/// </summary>
public static class RequestBodyLimit
{
    public const string Title = "Request body too large.";

    /// <summary>Problem type for 413 (RFC 9110 section 15.5.14); the framework defaults carry no type for this status. A protocol constant.</summary>
    public const string Type = "https://www.rfc-editor.org/rfc/rfc9110#section-15.5.14";

    public static IApplicationBuilder UseDeclaredRequestBodyLimit(this IApplicationBuilder app) =>
        app.Use(async (context, next) =>
        {
            var limit = context.GetEndpoint()?.Metadata.GetMetadata<IRequestSizeLimitMetadata>()?.MaxRequestBodySize;
            if (limit is null || context.Request.ContentLength is not { } declared || declared <= limit)
            {
                await next(context);
                return;
            }

            context.Response.StatusCode = StatusCodes.Status413PayloadTooLarge;
            // TryWrite: a caller whose Accept header excludes JSON gets the bare 413, not a server error.
            await context.RequestServices.GetRequiredService<IProblemDetailsService>().TryWriteAsync(new ProblemDetailsContext
            {
                HttpContext = context,
                ProblemDetails = { Status = StatusCodes.Status413PayloadTooLarge, Title = Title, Type = Type },
            });
        });
}
