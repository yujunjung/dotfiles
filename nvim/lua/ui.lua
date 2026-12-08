require("gitsigns").setup({
    on_attach = function(bufnr)
        local gs = require("gitsigns")
        local map = function(mode, lhs, rhs)
            vim.keymap.set(mode, lhs, rhs, { buffer = bufnr })
        end
        map("n", "]c", gs.next_hunk)
        map("n", "[c", gs.prev_hunk)
        map("n", "<leader>hs", gs.stage_hunk)
        map("n", "<leader>hr", gs.reset_hunk)
        map("n", "<leader>hp", gs.preview_hunk)
        map("n", "<leader>tb", gs.toggle_current_line_blame)
    end,
})

require("neo-tree").setup({
    close_if_last_window = true,
    window = { width = 30 },
    filesystem = {
        follow_current_file = { enabled = true },
        filtered_items = { hide_dotfiles = false, hide_gitignored = false },
    },
})

vim.keymap.set("n", "<leader>e", "<cmd>Neotree toggle<cr>", { desc = "Toggle file explorer" })

-- Mirror VSCode's "open folder": opening nvim on a directory shows the
-- explorer there instead of a bare netrw-less empty buffer.
vim.api.nvim_create_autocmd("VimEnter", {
    callback = function()
        if vim.fn.argc() == 1 and vim.fn.isdirectory(vim.fn.argv(0)) == 1 then
            vim.cmd.cd(vim.fn.argv(0))
            require("neo-tree.command").execute({ action = "show" })
        end
    end,
})
