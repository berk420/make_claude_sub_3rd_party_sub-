using System.Collections.Concurrent;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using ClaudeProxy.Hubs;
using Microsoft.AspNetCore.SignalR;

namespace ClaudeProxy.Services;

/// <summary>
/// Spawns a new `claude --print` process per user message and streams the JSON output
/// back through SignalR. Conversation continuity is maintained via --resume &lt;session_id&gt;.
/// </summary>
public sealed class ClaudeProcessService : IDisposable
{
    private sealed record ConnectionState(string? SessionId, bool Busy);

    private readonly ConcurrentDictionary<string, ConnectionState> _states = new();
    private readonly IHubContext<TerminalHub> _hubContext;
    private readonly IConfiguration _config;
    private readonly ILogger<ClaudeProcessService> _logger;
    private readonly string _claudePath;

    public ClaudeProcessService(
        IHubContext<TerminalHub> hubContext,
        IConfiguration config,
        ILogger<ClaudeProcessService> logger)
    {
        _hubContext = hubContext;
        _config = config;
        _logger = logger;
        _claudePath = config["Claude:ExecutablePath"] ?? "claude";
    }

    public void RegisterConnection(string connectionId)
    {
        _states[connectionId] = new ConnectionState(null, false);
        _logger.LogInformation("Registered connection {ConnectionId}", connectionId);
    }

    public void RemoveConnection(string connectionId)
    {
        _states.TryRemove(connectionId, out _);
        _logger.LogInformation("Removed connection {ConnectionId}", connectionId);
    }

    public async Task SendPromptAsync(string connectionId, string prompt, CancellationToken ct = default)
    {
        if (!_states.TryGetValue(connectionId, out var state))
        {
            _logger.LogWarning("No state for {ConnectionId}", connectionId);
            return;
        }

        if (state.Busy)
        {
            await _hubContext.Clients.Client(connectionId)
                .SendAsync("ReceiveOutput", "\r\n[Busy — wait for the current response to finish]\r\n", ct);
            return;
        }

        _states[connectionId] = state with { Busy = true };

        try
        {
            await RunClaudeAsync(connectionId, prompt, state.SessionId, ct);
        }
        finally
        {
            if (_states.TryGetValue(connectionId, out var current))
                _states[connectionId] = current with { Busy = false };
        }
    }

    private async Task RunClaudeAsync(
        string connectionId,
        string prompt,
        string? sessionId,
        CancellationToken ct)
    {
        var workDir = _config["Claude:WorkingDirectory"];
        if (string.IsNullOrWhiteSpace(workDir)) workDir = Directory.GetCurrentDirectory();

        // Build arguments: resume existing session or start new one
        var args = new StringBuilder("--print --output-format stream-json --verbose");
        if (!string.IsNullOrEmpty(sessionId))
            args.Append($" --resume {sessionId}");

        var startInfo = new ProcessStartInfo
        {
            FileName = _claudePath,
            Arguments = args.ToString(),
            UseShellExecute = false,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            CreateNoWindow = true,
            WorkingDirectory = workDir,
            StandardInputEncoding  = Encoding.UTF8,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding  = Encoding.UTF8,
        };

        Process process;
        try
        {
            process = new Process { StartInfo = startInfo };
            process.Start();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to start claude for {ConnectionId}", connectionId);
            await _hubContext.Clients.Client(connectionId)
                .SendAsync("SessionError", $"Failed to start Claude: {ex.Message}", ct);
            return;
        }

        _logger.LogInformation("Started claude (PID {Pid}) for {ConnectionId} | session={Session}",
            process.Id, connectionId, sessionId ?? "new");

        // Write prompt to stdin and close it so claude knows input is done
        await process.StandardInput.WriteLineAsync(prompt.AsMemory(), ct);
        process.StandardInput.Close();

        // Stream stdout line-by-line, parsing stream-json events
        string? capturedSessionId = sessionId;
        try
        {
            string? line;
            while ((line = await process.StandardOutput.ReadLineAsync(ct)) != null)
            {
                if (string.IsNullOrWhiteSpace(line)) continue;
                capturedSessionId = await ProcessJsonLineAsync(connectionId, line, capturedSessionId, ct);
            }
        }
        catch (OperationCanceledException) { }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Error reading claude output for {ConnectionId}", connectionId);
        }
        finally
        {
            await process.WaitForExitAsync(ct);
            _logger.LogInformation("claude exited (PID {Pid}) code={Code} [{ConnectionId}]",
                process.Id, process.ExitCode, connectionId);

            // Forward stderr to the client for debugging (shown in red)
            try
            {
                var err = await process.StandardError.ReadToEndAsync(ct);
                if (!string.IsNullOrWhiteSpace(err))
                {
                    _logger.LogWarning("claude stderr [{ConnectionId}]: {Err}", connectionId, err.Trim());
                    await _hubContext.Clients.Client(connectionId)
                        .SendAsync("ReceiveOutput", $"\x1b[31m[stderr] {err.Trim()}\x1b[0m\r\n", ct);
                }
            }
            catch { }

            try { if (!process.HasExited) process.Kill(true); }
            catch { }
            process.Dispose();
        }

        // Persist the session id for the next turn
        if (capturedSessionId != null && _states.TryGetValue(connectionId, out var s))
            _states[connectionId] = s with { SessionId = capturedSessionId };

        await _hubContext.Clients.Client(connectionId).SendAsync("ResponseComplete", ct);
    }

    private async Task<string?> ProcessJsonLineAsync(
        string connectionId,
        string json,
        string? currentSessionId,
        CancellationToken ct)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;

            if (!root.TryGetProperty("type", out var typeProp)) return currentSessionId;
            var type = typeProp.GetString();

            switch (type)
            {
                case "system":
                    if (root.TryGetProperty("session_id", out var sid))
                        return sid.GetString() ?? currentSessionId;
                    // Extract model and subscription info
                    if (root.TryGetProperty("model", out var model))
                    {
                        var subscType = root.TryGetProperty("subscriptionType", out var st) ? st.GetString() : "Pro";
                        await _hubContext.Clients.Client(connectionId).SendAsync("SystemInfo", new
                        {
                            model = model.GetString(),
                            plan = subscType,
                        }, ct);
                    }
                    break;

                case "rate_limit_event":
                    if (root.TryGetProperty("rate_limit_info", out var rli))
                    {
                        var resetsAt    = rli.TryGetProperty("resetsAt",      out var ra) ? ra.GetInt64() : 0L;
                        var limitType   = rli.TryGetProperty("rateLimitType", out var lt) ? lt.GetString() : "";
                        var status      = rli.TryGetProperty("status",        out var st2) ? st2.GetString() : "";
                        await _hubContext.Clients.Client(connectionId).SendAsync("RateLimitUpdate", new
                        {
                            resetsAt, limitType, status
                        }, ct);
                    }
                    break;

                case "assistant":
                    if (root.TryGetProperty("message", out var msg)
                        && msg.TryGetProperty("content", out var content)
                        && content.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var block in content.EnumerateArray())
                        {
                            if (block.TryGetProperty("type", out var bt) && bt.GetString() == "text"
                                && block.TryGetProperty("text", out var textProp))
                            {
                                var text = textProp.GetString();
                                if (!string.IsNullOrEmpty(text))
                                    await _hubContext.Clients.Client(connectionId)
                                        .SendAsync("ReceiveOutput", text, ct);
                            }
                        }
                    }
                    break;

                case "result":
                    // Send usage stats to the client
                    var costUsd    = root.TryGetProperty("total_cost_usd",  out var c) ? c.GetDouble() : 0;
                    var durationMs = root.TryGetProperty("duration_ms",     out var d) ? d.GetInt32()  : 0;
                    var inTokens   = 0; var outTokens = 0; var cacheRead = 0; var cacheWrite = 0;
                    if (root.TryGetProperty("usage", out var usage))
                    {
                        if (usage.TryGetProperty("input_tokens",              out var it))  inTokens   = it.GetInt32();
                        if (usage.TryGetProperty("output_tokens",             out var ot))  outTokens  = ot.GetInt32();
                        if (usage.TryGetProperty("cache_read_input_tokens",   out var cr))  cacheRead  = cr.GetInt32();
                        if (usage.TryGetProperty("cache_creation_input_tokens", out var cw)) cacheWrite = cw.GetInt32();
                    }
                    await _hubContext.Clients.Client(connectionId).SendAsync("UsageUpdate", new
                    {
                        costUsd, durationMs, inTokens, outTokens, cacheRead, cacheWrite
                    }, ct);

                    if (root.TryGetProperty("session_id", out var rsid))
                        return rsid.GetString() ?? currentSessionId;
                    break;
            }
        }
        catch (JsonException)
        {
            _logger.LogDebug("Non-JSON line from claude: {Line}", json[..Math.Min(json.Length, 80)]);
        }

        return currentSessionId;
    }

    public void Dispose()
    {
        _states.Clear();
    }
}
