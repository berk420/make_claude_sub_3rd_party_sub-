using ClaudeProxy.Services;
using Microsoft.AspNetCore.SignalR;

namespace ClaudeProxy.Hubs;

public sealed class TerminalHub : Hub
{
    private readonly ClaudeProcessService _processService;
    private readonly AuthService _auth;

    public TerminalHub(ClaudeProcessService processService, AuthService auth)
    {
        _processService = processService;
        _auth = auth;
    }

    public override async Task OnConnectedAsync()
    {
        var token = Context.GetHttpContext()?.Request.Query["access_token"].ToString();
        if (!_auth.ValidateToken(token))
        {
            Context.Abort();
            return;
        }

        _processService.RegisterConnection(Context.ConnectionId);
        await Clients.Caller.SendAsync("ReceiveOutput",
            "\x1b[1;36mClaude Terminal\x1b[0m — hazır. Prompt yaz ve Enter'a bas.\r\n\r\n");
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        _processService.RemoveConnection(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }

    public async Task SendInput(string prompt)
    {
        if (string.IsNullOrWhiteSpace(prompt)) return;
        using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(5));
        await _processService.SendPromptAsync(Context.ConnectionId, prompt, cts.Token);
    }
}
