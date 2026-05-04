using ClaudeProxy.Hubs;
using ClaudeProxy.Services;
using Microsoft.AspNetCore.SignalR;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSignalR(options =>
{
    options.MaximumReceiveMessageSize = 1024 * 1024;
    options.EnableDetailedErrors = builder.Environment.IsDevelopment();
});

builder.Services.AddSingleton<ClaudeProcessService>();
builder.Services.AddSingleton<AuthService>();

var allowedOrigins = builder.Configuration
    .GetSection("Cors:AllowedOrigins")
    .Get<string[]>() ?? ["http://localhost:5173"];

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        if (allowedOrigins.Contains("*"))
            policy.SetIsOriginAllowed(_ => true);
        else
            policy.WithOrigins(allowedOrigins);
        policy.AllowAnyHeader().AllowAnyMethod().AllowCredentials();
    });
});

builder.Services.AddHealthChecks();

var app = builder.Build();

app.UseCors();
app.MapHealthChecks("/health");

// Auth endpoint
app.MapPost("/api/auth", (AuthRequest req, AuthService auth, HttpContext ctx) =>
{
    var ip = ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown";
    var (ok, error, token) = auth.TryLogin(req.Key, ip);
    if (!ok) return Results.Json(new { error }, statusCode: 401);
    return Results.Ok(new { token });
});

// Usage endpoint — runs `claude --print /usage` and parses the output
app.MapGet("/api/usage", async (IConfiguration config, AuthService auth, HttpRequest req) =>
{
    var token = req.Query["access_token"].ToString();
    if (!auth.ValidateToken(token)) return Results.Unauthorized();

    var claudePath = config["Claude:ExecutablePath"] ?? "claude";
    var workDir    = config["Claude:WorkingDirectory"] ?? Directory.GetCurrentDirectory();

    var psi = new System.Diagnostics.ProcessStartInfo
    {
        FileName = claudePath,
        Arguments = "--print --output-format stream-json --verbose",
        UseShellExecute = false,
        RedirectStandardInput  = true,
        RedirectStandardOutput = true,
        RedirectStandardError  = true,
        CreateNoWindow = true,
        WorkingDirectory = workDir,
        StandardOutputEncoding = System.Text.Encoding.UTF8,
    };

    using var p = new System.Diagnostics.Process { StartInfo = psi };
    try { p.Start(); } catch (Exception ex) { return Results.Problem(ex.Message); }

    await p.StandardInput.WriteLineAsync("/usage");
    p.StandardInput.Close();

    string resultText = "";
    string? line;
    while ((line = await p.StandardOutput.ReadLineAsync()) != null)
    {
        if (string.IsNullOrWhiteSpace(line)) continue;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(line);
            var root = doc.RootElement;
            if (root.TryGetProperty("type", out var t) && t.GetString() == "result"
                && root.TryGetProperty("result", out var r))
                resultText = r.GetString() ?? "";
        }
        catch { }
    }

    // Parse usage text — extract percentages and reset times
    var sessionMatch  = System.Text.RegularExpressions.Regex.Match(resultText, @"(\d+(?:\.\d+)?)\s*%\s*used");
    var weeklyMatch   = System.Text.RegularExpressions.Regex.Match(resultText, @"(\d+(?:\.\d+)?)\s*%\s*used",
                            System.Text.RegularExpressions.RegexOptions.None);
    var resetMatches  = System.Text.RegularExpressions.Regex.Matches(resultText, @"[Rr]esets?\s+(.+?)(?:\n|$)");
    var planMatch     = System.Text.RegularExpressions.Regex.Match(resultText, @"\b(Free|Pro|Max|Team|Enterprise)\b");
    var percentages   = System.Text.RegularExpressions.Regex.Matches(resultText, @"(\d+(?:\.\d+)?)\s*%");

    var pcts    = percentages.Select(m => double.TryParse(m.Groups[1].Value, out var v) ? v : 0).ToList();
    var resets  = resetMatches.Select(m => m.Groups[1].Value.Trim()).ToList();

    return Results.Ok(new
    {
        raw         = resultText,
        plan        = planMatch.Success ? planMatch.Value : "Pro",
        sessionPct  = pcts.Count > 0 ? pcts[0] : 0,
        weeklyPct   = pcts.Count > 1 ? pcts[1] : 0,
        sessionReset= resets.Count > 0 ? resets[0] : "",
        weeklyReset = resets.Count > 1 ? resets[1] : "",
    });
});

// SignalR auth: token via query string
app.UseRouting();
app.MapHub<TerminalHub>("/terminalHub");

app.Run();

record AuthRequest(string Key);
