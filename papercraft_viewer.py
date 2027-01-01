from plugins.metadata.base import BaseMetadataProvider


class PapercraftViewerProvider(BaseMetadataProvider):
    id = "papercraft_viewer"
    name = "페이퍼크래프트"
    is_searchable = False
    config_schema = []
    category_tab = {
        "title": "페이퍼크래프트",
        "icon": "fa-solid fa-scissors",
        "order": 86,
        "sessions": ["general"],
    }

    def search(self, db_type, query):
        return {"success": True, "items": []}

    def apply(self, db_type, book_id, item_data):
        return False, "보기 전용 플러그인입니다."

    def get_dashboard_data(self, db_type, limit=10):
        return {"success": True, "items": []}
