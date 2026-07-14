from app.services.file_registry_service import file_registry_service, FileRegistryService


def get_file_registry() -> FileRegistryService:
    return file_registry_service
