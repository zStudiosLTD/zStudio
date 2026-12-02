/**
 * Every MCP tool name, in one place.
 *
 * - CoreTool: advertised in tools/list, so the AI always sees them. Keep this list small:
 *   it is resent every turn, and some clients (Antigravity) cap the tools per server.
 * - ActionTool: not advertised. The AI reaches them through run_action after a skill names
 *   one or describe_actions lists it, so this list can grow without cost.
 * - DispatchTool: the two core tools that give access to the actions.
 *
 * The renderer handles the same names over IPC (mcp-request), so tool modules pass these
 * consts to host.call() too.
 *
 * To promote an action to core (or demote one), move its entry between CoreTool and
 * ActionTool and move its registration between mcp/core/ and mcp/actions/. The compiler
 * flags whichever half you forget.
 */

export const CoreTool = {
    // inspection + docs
    GET_SCENE: "get_scene",
    LIST_ELEMENTS: "list_elements",
    GET_ELEMENT: "get_element",
    GET_GLOBAL_POSITION: "get_global_position",
    CAPTURE_SCENE: "capture_scene",
    GET_CONTEXT: "get_context",
    GET_ZSTUDIO_DOCS: "get_zstudio_docs",
    // elements
    CREATE_CONTAINER: "create_container",
    CREATE_TEXT: "create_text",
    CREATE_COMPONENT: "create_component",
    DELETE_ELEMENT: "delete_element",
    DUPLICATE_ELEMENT: "duplicate_element",
    DUPLICATE_TEMPLATE: "duplicate_template",
    WRAP_ELEMENTS: "wrap_elements",
    BREAK_CONTAINER: "break_container",
    MOVE_ELEMENT: "move_element",
    RENAME_ELEMENT: "rename_element",
    // hierarchy / context
    RAISE_ELEMENT: "raise_element",
    LOWER_ELEMENT: "lower_element",
    ENTER_CONTAINER: "enter_container",
    EXIT_CONTAINER: "exit_container",
    // templates / container setup
    LIST_TEMPLATES: "list_templates",
    INSTANTIATE_TEMPLATE: "instantiate_template",
    RENAME_TEMPLATE: "rename_template",
    SET_CONTAINER_TYPE: "set_container_type",
    SET_ELEMENT_FLAGS: "set_element_flags",
    // transform
    SET_TRANSFORM: "set_transform",
    SET_SIZE: "set_size",
    SET_ALPHA: "set_alpha",
    SET_VISIBILITY: "set_visibility",
    SET_PIVOT: "set_pivot",
    // text
    SET_TEXT_CONTENT: "set_text_content",
    SET_TEXT_STYLE: "set_text_style",
    // orientation
    GET_ORIENTATION: "get_orientation",
    ROTATE_ORIENTATION: "rotate_orientation",
    IMPRINT_ORIENTATION: "imprint_orientation",
    SET_SCREEN_ANCHOR: "set_screen_anchor",
    // animation
    SET_FRAME: "set_frame",
    SET_KEYFRAME: "set_keyframe",
    LIST_KEYFRAMES: "list_keyframes",
    SET_EASING: "set_easing",
    ANIMATE_CHARACTER: "animate_character",
    // scene
    UNDO: "undo",
    REDO: "redo",
    SAVE_SCENE: "save_scene",
    LOAD_SCENE: "load_scene",
    TEST_SCENE: "test_scene",
    LIST_SCENES: "list_scenes",
    SWITCH_SCENE: "switch_scene",
    // assets
    IMPORT_IMAGE: "import_image",
    IMPORT_SPINE: "import_spine",
    LIST_IMAGE_MODELS: "list_image_models",
    GENERATE_IMAGE: "generate_image",
    IMAGE_TO_IMAGE: "image_to_image",
    RESKIN_IMAGES: "reskin_images",
} as const;

//these are tools that need to be requested separately from the core tools, but are still considered "core" in that they are not run_action actions
export const ActionTool = {
    // editor / viewport
    GET_SELECTION: "get_selection",
    SELECT_ELEMENT: "select_element",
    FOCUS_ON_STAGE: "focus_on_stage",
    FOCUS_ON_ITEM: "focus_on_item",
    SET_GUIDES: "set_guides",
    // scene
    NEW_SCENE: "new_scene",
    SET_STAGE_COLOR: "set_stage_color",
    SET_RESOLUTION: "set_resolution",
    RELOAD_FROM_DISK: "reload_from_disk",
    COPY_TO_SCENE_CLIPBOARD: "copy_to_scene_clipboard",
    PASTE_SCENE_CLIPBOARD: "paste_scene_clipboard",
    DELETE_TEMPLATE: "delete_template",
    // scene validation
    GENERATE_VALIDATION_FILE: "generate_validation_file",
    ATTACH_VALIDATION_FILE: "attach_validation_file",
    VALIDATE_SCENE: "validate_scene",
    // layout / appearance
    SET_SKEW: "set_skew",
    SET_MASK: "set_mask",
    SET_DROP_SHADOW: "set_drop_shadow",
    SET_BLUR_FILTER: "set_blur_filter",
    SET_COLOR_MATRIX_FILTER: "set_color_matrix_filter",
    ALIGN_ELEMENTS: "align_elements",
    DISTRIBUTE_ELEMENTS: "distribute_elements",
    COPY_PROPERTIES: "copy_properties",
    // timeline
    GET_FRAME: "get_frame",
    GET_TIMELINE_INFO: "get_timeline_info",
    SET_TIMELINE_LENGTH: "set_timeline_length",
    DELETE_KEYFRAME: "delete_keyframe",
    SET_FPS: "set_fps",
    ADD_FRAME: "add_frame",
    REMOVE_FRAME: "remove_frame",
    ADD_CUE_POINT: "add_cue_point",
    DELETE_CUE_POINT: "delete_cue_point",
    LIST_CUE_POINTS: "list_cue_points",
    // bones / character animation
    GET_BONE_TREE: "get_bone_tree",
    SET_PARENT_BONE: "set_parent_bone",
    SET_BONE_CONSTRAINT: "set_bone_constraint",
    RIG_CHARACTER: "rig_character",
    CHECK_ANIMATION: "check_animation",
    PREVIEW_ANIMATION: "preview_animation",
    // text
    SET_TEXT_TYPE: "set_text_type",
    SET_TEXT_FILL: "set_text_fill",
    SET_TEXT_STROKE: "set_text_stroke",
    SET_TEXT_WORD_WRAP: "set_text_word_wrap",
    SET_TEXT_DROP_SHADOW: "set_text_drop_shadow",
    LOAD_TEXT_FONT_JSON: "load_text_font_json",
    SET_DEFAULT_FONT: "set_default_font",
    IMPORT_BITMAP_FONT: "import_bitmap_font",
    SET_BITMAP_FONT_METRICS: "set_bitmap_font_metrics",
    // sprites
    REPLACE_IMAGE: "replace_image",
    TRIM_IMAGE: "trim_image",
    SET_SPRITE_TYPE: "set_sprite_type",
    SET_NINE_SLICE: "set_nine_slice",
    IMPORT_ANIMATED_SPRITE: "import_animated_sprite",
    SET_ANIMATED_SPRITE: "set_animated_sprite",
    // particles
    IMPORT_PARTICLE: "import_particle",
    GET_PARTICLE_SETTINGS: "get_particle_settings",
    SET_PARTICLE_SETTINGS: "set_particle_settings",
    // spine
    GET_SPINE_INFO: "get_spine_info",
    SET_SPINE_ANIMATION: "set_spine_animation",
    SET_SPINE_SKIN: "set_spine_skin",
    SET_SPINE_PLAY_ON_START: "set_spine_play_on_start",
    // user components (Components → Add/Remove…)
    LIST_USER_COMPONENTS: "list_user_components",
    ADD_USER_COMPONENTS: "add_user_components",
    REMOVE_USER_COMPONENTS: "remove_user_components",
    CREATE_USER_COMPONENT: "create_user_component",
    // skill libraries (Help → AI Skill Libraries…)
    LIST_SKILL_LIBRARIES: "list_skill_libraries",
    ADD_SKILL_LIBRARY: "add_skill_library",
    REMOVE_SKILL_LIBRARY: "remove_skill_library",
} as const;

export const DispatchTool = {
    RUN_ACTION: "run_action",
    DESCRIBE_ACTIONS: "describe_actions",
} as const;

/** Requests tools send to the renderer that are not tools themselves. */
export const RendererRequest = {
    /** The image files used by named elements / the selection (AI image tools). */
    IMAGE_PATHS: "image_paths",
    /** The 'used in code' tree and the saved scene path (scene validation). */
    VALIDATION_TREE: "validation_tree",
    /** validation.json was written: refresh the Attributes panel. */
    VALIDATION_ATTACHED: "validation_attached",
} as const;

/** Requests answered by the tab host (index.html), not by a scene renderer. */
export const TabHostRequest = {
    LIST_TABS: "host:list_tabs",
    SHOW_TAB: "host:show_tab",
} as const;

export type CoreToolName = typeof CoreTool[keyof typeof CoreTool];
export type ActionToolName = typeof ActionTool[keyof typeof ActionTool];
export type ToolName = CoreToolName | ActionToolName;

/** The tools advertised to clients (plus run_action / describe_actions). */
export const CORE_TOOLS: ReadonlySet<string> = new Set<string>(Object.values(CoreTool));
export const ACTION_TOOLS: ReadonlySet<string> = new Set<string>(Object.values(ActionTool));
