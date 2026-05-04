using System.Collections.Concurrent;

namespace ClaudeProxy.Services;

public sealed class AuthService
{
    private record RateEntry(int Attempts, DateTime LockedUntil);

    private readonly string _accessKey;
    private readonly ConcurrentDictionary<string, RateEntry> _rate = new();
    private readonly ConcurrentDictionary<string, DateTime> _sessions = new();

    public AuthService(IConfiguration cfg)
    {
        _accessKey = cfg["Auth:AccessKey"] ?? throw new InvalidOperationException("Auth:AccessKey not configured");
    }

    public (bool ok, string? error, string? token) TryLogin(string key, string ip)
    {
        _rate.TryGetValue(ip, out var entry);

        if (entry != null && entry.LockedUntil > DateTime.UtcNow)
        {
            var remaining = (int)(entry.LockedUntil - DateTime.UtcNow).TotalMinutes;
            return (false, $"Too many attempts. Try again in {remaining} minutes.", null);
        }

        if (key != _accessKey)
        {
            var attempts = (entry?.Attempts ?? 0) + 1;
            var lockUntil = attempts >= 3 ? DateTime.UtcNow.AddHours(3) : DateTime.MinValue;
            _rate[ip] = new RateEntry(attempts, lockUntil);
            var left = 3 - attempts;
            return (false, left > 0 ? $"Wrong key. {left} attempt(s) left." : "Locked for 3 hours.", null);
        }

        _rate.TryRemove(ip, out _);
        var token = Guid.NewGuid().ToString("N");
        _sessions[token] = DateTime.UtcNow.AddHours(24);
        return (true, null, token);
    }

    public bool ValidateToken(string? token)
    {
        if (string.IsNullOrEmpty(token)) return false;
        if (!_sessions.TryGetValue(token, out var exp)) return false;
        if (exp < DateTime.UtcNow) { _sessions.TryRemove(token, out _); return false; }
        return true;
    }
}
