import * as as3 from "as3";
import { Vector, int, uint } from "as3";
import { TextField, TextFormat, TextFormatAlign } from "flash/text";
import { Bookmark, BookmarksDisplayList, BookmarksPopupMenuItem, KEYS, MapRoom3BookmarksPopup, POPUPS , GLOBAL } from "@game";

export class BookmarksPopup extends MapRoom3BookmarksPopup {
    static {
        as3.fields(this, { ioEmpty: null, m_BookmarkDisplayList: null });
    }

    private static readonly MAX_BOOKMARKS_DISPLAY_LIST_LENGTH: uint = 10;
    private m_BookmarkDisplayList: BookmarksDisplayList;
    private ioEmpty: TextField;

    public $ctor(): void {
        super.$ctor();
        this.titleText.text = KEYS.Get("mr3_bookmarks_popup_title");
        this.contentsFrame.mouseEnabled = false;
        this.contentsMask.mouseEnabled = false;
    }

    public Show(param1: Vector<Bookmark>): void {
        this.Hide();
        this.m_BookmarkDisplayList = new BookmarksDisplayList(param1, as3.bind(this, this.CreateNewBookmarksPopupMenuItem), BookmarksPopup.MAX_BOOKMARKS_DISPLAY_LIST_LENGTH);
        this.contentsContainer.addChild(this.m_BookmarkDisplayList);
        // (Inferno-only, 16 December: an empty list says how to add one)
        if (this.ioEmpty) {
            this.ioEmpty.visible = false;
        }
        if (GLOBAL.INFERNO_ONLY && (!param1 || param1.length == 0)) {
            if (!this.ioEmpty) {
                this.ioEmpty = new TextField();
                this.ioEmpty.defaultTextFormat = new TextFormat("Verdana", 13, 0x4A2A14, false, null, null, null, null, TextFormatAlign.CENTER);
                this.ioEmpty.wordWrap = true;
                this.ioEmpty.multiline = true;
                this.ioEmpty.selectable = false;
                this.ioEmpty.mouseEnabled = false;
                this.ioEmpty.width = 380;
                this.ioEmpty.height = 80;
            }
            this.ioEmpty.text = KEYS.Get("io_mr3_no_bookmarks");
            this.ioEmpty.x = this.contentsFrame.x + (this.contentsFrame.width - this.ioEmpty.width) / 2;
            this.ioEmpty.y = this.contentsFrame.y + 40;
            this.ioEmpty.visible = true;
            this.addChild(this.ioEmpty);
        }
        POPUPS.Push(this);
    }

    private CreateNewBookmarksPopupMenuItem(param1: Bookmark, param2: int): BookmarksPopupMenuItem {
        return new BookmarksPopupMenuItem(param1);
    }

    public Hide(): void {
        POPUPS.Next();
        if (this.m_BookmarkDisplayList != null) {
            this.contentsContainer.removeChild(this.m_BookmarkDisplayList);
            this.m_BookmarkDisplayList = null;
        }
    }

    public Refresh(): void {
        if (this.m_BookmarkDisplayList != null) {
            this.m_BookmarkDisplayList.Refresh();
        }
    }
}
