# fisher installs plugins into a vendor directory, so that the tracked
# directories here hold only our own files.
set --global fisher_path $__fish_user_data_dir/vendor

set fish_function_path $fish_function_path[1] $fisher_path/functions $fish_function_path[2..]
set fish_complete_path $fish_complete_path[1] $fisher_path/completions $fish_complete_path[2..]

for file in $fisher_path/conf.d/*.fish
    source $file
end
